export const dynamic = 'force-dynamic'

import { requireSession } from '@/lib/require-session'
import { getGlobalRange, parseLocalDate, startOfDay, endOfDay, agoraBrasilia } from '@/lib/date-range'
import { calcularFaturamento, calcularMetaDinamica } from '@/lib/meta-dinamica'

// Cache em memória de curta duração: evita recomputar a mesma combinação de filtros
// quando o Topbar e a página ativa pedem os mesmos dados quase ao mesmo tempo, ou
// quando o polling repete a chamada antes de qualquer coisa ter mudado no período.
type CacheEntry = { data: unknown; expiresAt: number }
const RESPONSE_CACHE_TTL_MS = 20_000
const responseCache = new Map<string, CacheEntry>()

function getCachedResponse(key: string) {
  const entry = responseCache.get(key)
  if (!entry) return null
  if (entry.expiresAt < Date.now()) {
    responseCache.delete(key)
    return null
  }
  return entry.data
}

function setCachedResponse(key: string, data: unknown) {
  responseCache.set(key, { data, expiresAt: Date.now() + RESPONSE_CACHE_TTL_MS })
}

type Lead = {
  id: number
  name?: string | null
  pipeline_id?: string | null
  status_id?: string | null
  medico?: string | null
  faturamento?: number | string | null
  venda?: number | string | null
  created_at?: string | null
  updated_at?: string | null
  closed_at?: string | null
  closest_task_at?: string | null
  scheduled_at?: string | null
  campanha?: string | null
  source?: string | null
  tag?: string | null
  Produto?: string | string[] | null
  Atendimento?: string | null
  Convenio?: string | null
  Data_de_atendimento?: string | null
  utm_campaing?: string | null
  utm_content?: string | null
}

function normalize(value: unknown) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toUpperCase()
}

function statusIs(lead: Lead, status: string) {
  return normalize(lead.status_id) === normalize(status)
}

function toNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return 0
  if (typeof value === 'number') return value

  const raw = String(value).trim()
  if (!raw) return 0

  const normalized = raw.replace(/\s/g, '').replace(/\./g, '').replace(',', '.')
  const parsed = Number(normalized)

  return Number.isFinite(parsed) ? parsed : 0
}

function hasVenda(lead: Lead) {
  return toNumber(lead.venda) > 0
}

function normalizeCampaignName(name?: string | null) {
  if (!name) return 'Sem origem'

  let normalized = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

  // aliases manuais
  if (
    normalized.includes('link bio') ||
    normalized.includes('link da bio')
  ) {
    return 'LINK BIO DR RODOLPHO'
  }

  if (normalized === 'outros') {
    return 'OUTROS'
  }

  if (
    normalized.includes('organico') ||
    normalized.includes('sem campanha')
  ) {
    return 'Orgânico (sem campanha)'
  }

  return normalized.toUpperCase()
}

// Retorna o campo bruto de origem do lead de acordo com o modo escolhido:
// 'campanha' agrupa por utm_campaing, 'anuncio' agrupa por utm_content. Por
// padrão (fallbackCampanha=true), quando o utm específico do modo vem vazio,
// cai pra coluna "campanha" em vez de virar "Sem origem" — nos dois modos,
// já que campanha ainda é um agrupamento melhor que nada. Passe
// fallbackCampanha=false só se precisar do valor cru do utm, sem fallback.
function origemField(
  lead: Lead,
  modo: 'campanha' | 'anuncio',
  fallbackCampanha = true
) {
  const utmEspecifico =
    modo === 'anuncio' ? lead.utm_content : lead.utm_campaing

  const valor = (utmEspecifico || '').trim()
  if (valor) return valor

  if (fallbackCampanha) {
    return (lead.campanha || '').trim()
  }

  return ''
}

// PARSE LOCAL MANUAL — sem UTC
function parseDateLocal(value?: string | null) {
  if (!value) return null

  const clean = String(value)
    .trim()
    .replace('T', ' ')
    .replace(/([+-]\d{2}:\d{2})$/, '')
.replace('Z', '')

  const match = clean.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?(?:\.(\d{1,3}))?)?$/
  )

  if (!match) return null

  const [, y, m, d, hh = '0', mm = '0', ss = '0', ms = '0'] = match

  return new Date(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh),
    Number(mm),
    Number(ss),
    Number(ms.padEnd(3, '0'))
  )
}

function parseDataAmplimed(value?: string | null) {
  if (!value) return null

  const match = String(value).match(
    /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/
  )

  if (!match) return null

  const [, dia, mes, ano, hora, minuto] = match

  return new Date(
    Number(ano),
    Number(mes) - 1,
    Number(dia),
    Number(hora),
    Number(minuto),
    0,
    0
  )
}

function getWeekRangeSaturdayToFriday(baseDate: Date) {
  const current = startOfDay(baseDate)
  const day = current.getDay()
  const diffToSaturday = day === 6 ? 0 : day + 1

  const start = new Date(current)
  start.setDate(current.getDate() - diffToSaturday)

  const end = new Date(start)
  end.setDate(start.getDate() + 6)


  return { start: startOfDay(start), end: endOfDay(end) }
}
function getNextWeekRangeSaturdayToFriday(baseDate: Date) {
  const thisWeek = getWeekRangeSaturdayToFriday(baseDate)

  const start = new Date(thisWeek.start)
  start.setDate(start.getDate() + 7)

  const end = new Date(thisWeek.end)
  end.setDate(end.getDate() + 7)

  return {
    start: startOfDay(start),
    end: endOfDay(end),
  }
}
function getPreviousRange(periodo: string, start: Date, end: Date) {
  const previousStart = new Date(start)
  const previousEnd = new Date(end)

  if (periodo === 'hoje' || periodo === 'ontem') {
    previousStart.setDate(start.getDate() - 1)
    previousEnd.setDate(end.getDate() - 1)

    return {
      start: startOfDay(previousStart),
      end: endOfDay(previousEnd),
    }
  }

  if (periodo === 'semana') {
    previousStart.setDate(start.getDate() - 7)
    previousEnd.setDate(end.getDate() - 7)

    return {
      start: startOfDay(previousStart),
      end: endOfDay(previousEnd),
    }
  }

  if (periodo === 'mes-atual' || periodo === 'mes-passado') {
    return {
      start: startOfDay(new Date(start.getFullYear(), start.getMonth() - 1, 1)),
      end: endOfDay(new Date(start.getFullYear(), start.getMonth(), 0)),
    }
  }

  const diff = end.getTime() - start.getTime()
  const days = Math.floor(diff / (1000 * 60 * 60 * 24)) + 1

  previousStart.setDate(start.getDate() - days)
  previousEnd.setDate(end.getDate() - days)

  return {
    start: startOfDay(previousStart),
    end: endOfDay(previousEnd),
  }
}

function inRange(date: Date | null, start: Date, end: Date) {
  if (!date) return false
  return date >= start && date <= end
}

function safePercent(part: number, total: number) {
  if (!total) return 0
  return (part / total) * 100
}

const MEDICOS_VASCULAR = ['DR. RODOLPHO REIS', 'DRA. CLAUDIA LAMEIRA']
const MEDICOS_EMAGRECIMENTO = ['DR. BRENO PITANGUI']

function segmentoDoLead(lead: Lead): 'vascular' | 'emagrecimento' | null {
  const utm = normalize(lead.utm_campaing)
  const med = normalize(lead.medico)

  if (utm.includes('BRENO') || med.includes('BRENO')) return 'emagrecimento'

  if (
    utm.includes('RODOLPHO') ||
    utm.includes('CLAUDIA') ||
    med.includes('RODOLPHO') ||
    med.includes('CLAUDIA')
  ) {
    return 'vascular'
  }

  return null
}

function filterBySegmento(leads: Lead[], segmento: string) {
  if (segmento === 'geral') return leads

  return leads.filter((lead) => segmentoDoLead(lead) === segmento)
}

const META_TICKET_MEDIO = 2800
const META_MENSAL_NPS = 25

// Meta mensal de vendas: R$ 750.000 até agosto/2026 (inclusive), R$ 1.000.000
// de setembro a outubro/2026 (inclusive) — a meta subiu só a partir desse mês,
// meses anteriores continuam valendo pela meta antiga. `mes` é 0-indexado
// (padrão JS Date: janeiro = 0).
//
// Novembro/2026 tem meta própria fixa de R$ 1.000.000. Dezembro/2026 começa
// em R$ 500.000 e é ajustado pelo resultado de novembro (sobra ou falta
// "rola" pra frente) — ver calcularMetaDinamica em src/lib/meta-dinamica.ts,
// mesma regra. `metaDezembroAjustada` é calculado uma vez por requisição
// (ver GET, logo após o Promise.all) e usado aqui.
let metaDezembroAjustada = 500000

// Meta dinâmica de "hoje" (igual à do card Perspectiva de venda e dos avisos
// do Slack): o que faltava pra meta do mês ao abrir o dia (vendas de hoje não
// entram) dividido pelos dias úteis que restam nele, contando hoje — recalculada a cada
// requisição (ver GET, logo após o Promise.all). Fora da janela nov/dez-2026
// fica null e o filtro "Hoje"/"Ontem" cai na meta estática de sempre (mês ÷
// dias úteis do mês).
let metaDiariaHojeDinamica: number | null = null

function getMetaMensalVendas(ano: number, mes: number) {
  if (ano === 2026 && mes === 10) return 1000000 // novembro
  if (ano === 2026 && mes === 11) return metaDezembroAjustada // dezembro

  const CORTE_ANO = 2026
  const CORTE_MES = 8 // setembro

  if (ano > CORTE_ANO || (ano === CORTE_ANO && mes >= CORTE_MES)) {
    return 1000000
  }

  return 750000
}


function isDiaUtil(date: Date) {
  const day = date.getDay()
  return day >= 1 && day <= 5
}

function countDiasUteis(start: Date, end: Date) {
  let count = 0
  const current = startOfDay(new Date(start))

  while (current <= end) {
    if (isDiaUtil(current)) count++
    current.setDate(current.getDate() + 1)
  }

  return count
}

// Dias úteis já "decorridos" dentro de um período: do início até hoje, ou
// até o fim do período se ele já tiver terminado por completo. Usado pro
// "Ritmo" (R$ por dia útil) dos cards Comercial — um período que ainda não
// acabou (ex: mês atual) não pode dividir pelos dias úteis inteiros dele,
// senão o ritmo fica artificialmente baixo nos primeiros dias.
function countDiasUteisDecorridos(start: Date, end: Date, hoje: Date) {
  const fimDecorrido = new Date(Math.min(end.getTime(), startOfDay(hoje).getTime()))
  if (fimDecorrido < start) return 0
  return countDiasUteis(start, fimDecorrido)
}

// Quantidade de dias úteis (segunda a sexta) de um mês específico.
// Não desconta feriados.
function getBusinessDaysInMonth(ano: number, mes: number) {
  const inicio = new Date(ano, mes, 1)
  const fim = new Date(ano, mes + 1, 0)

  return countDiasUteis(inicio, fim)
}

// Meta diária do mês ao qual a data pertence: meta mensal daquele mês
// (ver getMetaMensalVendas) dividida apenas pelos dias úteis do mês
// (nunca pelos dias corridos).
function getDailyGoalForMonth(data: Date) {
  const diasUteisDoMes = getBusinessDaysInMonth(data.getFullYear(), data.getMonth())
  const metaMensal = getMetaMensalVendas(data.getFullYear(), data.getMonth())

  return diasUteisDoMes > 0 ? metaMensal / diasUteisDoMes : 0
}

// Soma a meta diária (do mês correspondente a cada dia) de todo dia útil
// dentro do intervalo. Se o intervalo atravessar meses diferentes, cada dia
// usa a meta diária do seu próprio mês.
function sumDailyGoalsInRange(start: Date, end: Date) {
  let total = 0
  const current = startOfDay(new Date(start))
  const fim = startOfDay(new Date(end))

  while (current <= fim) {
    if (isDiaUtil(current)) {
      total += getDailyGoalForMonth(current)
    }
    current.setDate(current.getDate() + 1)
  }

  return total
}

function getMetaNps(start: Date, end: Date) {
  const mesInicio = new Date(start.getFullYear(), start.getMonth(), 1)
  const mesFim = new Date(start.getFullYear(), start.getMonth() + 1, 0)

  const diasUteisMes = countDiasUteis(mesInicio, mesFim)
  const diasUteisPeriodo = Math.max(1, countDiasUteis(start, end))

  return Math.round((META_MENSAL_NPS / diasUteisMes) * diasUteisPeriodo)
}

// Função única para obter a meta de vendas de qualquer período.
//
// Regras:
// - Mês atual / mês passado / mês inteiro selecionado: meta mensal cheia do
//   mês em questão (ver getMetaMensalVendas — R$ 750.000 até agosto/2026,
//   R$ 1.000.000 a partir de setembro/2026).
// - Hoje / ontem: meta diária do mês da data (meta mensal do mês / dias úteis do mês).
// - Semana / personalizado / qualquer intervalo parcial: soma da meta diária
//   de cada dia útil dentro do intervalo (usando a meta diária do mês de cada dia —
//   um período que atravessa a virada de mês muda de meta no meio automaticamente).
function getGoalForPeriod(startDate: Date, endDate: Date, periodType: string) {
  const startDay = startOfDay(startDate)
  const endDay = startOfDay(endDate)

  const mesCompletoInicio = startOfDay(
    new Date(startDay.getFullYear(), startDay.getMonth(), 1)
  )

  const mesCompletoFim = startOfDay(
    new Date(startDay.getFullYear(), startDay.getMonth() + 1, 0)
  )

  const selecionouMesInteiro =
    startDay.getTime() === mesCompletoInicio.getTime() &&
    endDay.getTime() === mesCompletoFim.getTime()

  if (
    periodType === 'mes-atual' ||
    periodType === 'mes-passado' ||
    selecionouMesInteiro
  ) {
    return getMetaMensalVendas(startDay.getFullYear(), startDay.getMonth())
  }

  if (periodType === 'hoje') {
    return metaDiariaHojeDinamica ?? getDailyGoalForMonth(startDay)
  }

  if (periodType === 'ontem') {
    return getDailyGoalForMonth(startDay)
  }

  return sumDailyGoalsInRange(startDay, endDay)
}

function getMetaVendas(periodo: string, start: Date, end: Date) {
  return getGoalForPeriod(start, end, periodo)
}

function buildEvolucaoDiaria(
  vendasLeads: Lead[],
  consultaLeads: Lead[],
  range: { start: Date; end: Date }
) {
  const result: {
    data: string
    label: string
    leads: number
    vendasValor: number
    desqualificados: number
  }[] = []

  const current = new Date(range.start)

  while (current <= range.end) {
    const dayStart = startOfDay(new Date(current))
    const dayEnd = endOfDay(new Date(current))

    const leadsCount = consultaLeads.filter((l) => {
      const d = parseDateLocal(l.created_at)
      return d && d >= dayStart && d <= dayEnd
    }).length

    const desqualificadosCount = consultaLeads.filter((l) => {
      if (!statusIs(l, 'PERDEU [NÃO QUALIFICADO]')) return false
      const d = parseDateLocal(l.created_at)
      return d && d >= dayStart && d <= dayEnd
    }).length

    // Mesmo critério de "Valor total de vendas" do Comercial III
    // (propostasFechadasLeads): só conta quem está com status VENDA GANHA.
    // Sem esse filtro, um lead com o campo venda preenchido mas perdido ou
    // em outro status também entrava na soma, inflando o total do dia acima
    // do valor oficial do card Comercial III.
    const vendasDoDia = vendasLeads.filter((l) => {
      if (!statusIs(l, 'VENDA GANHA')) return false
      if (!hasVenda(l)) return false
      const d = parseDateLocal(l.closed_at)
      return d && d >= dayStart && d <= dayEnd
    })

    const vendasValor = vendasDoDia.reduce((acc, l) => acc + toNumber(l.venda), 0)

    const day = current.getDate().toString().padStart(2, '0')
    const month = (current.getMonth() + 1).toString().padStart(2, '0')

    result.push({
      data: `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}`,
      label: `${day}/${month}`,
      leads: leadsCount,
      vendasValor,
      desqualificados: desqualificadosCount,
    })

    current.setDate(current.getDate() + 1)
  }

  return result
}

function buildOrigens(
  leads: Lead[],
  modo: 'campanha' | 'anuncio' = 'campanha',
  fallbackCampanha = true,
  somenteCampanha = false
) {
  const map: Record<
    string,
    {
      quantidade: number
      detalhes: Record<string, number>
    }
  > = {}

  for (const lead of leads) {
    // Maiúsculas pra agrupar junto variações de caixa do mesmo valor vindas
    // do Kommo (ex: "FACEBOOK" e "Facebook" são a mesma origem, só
    // digitadas diferente) — sem isso cada grafia virava uma barra própria
    // no card, fragmentando a contagem de uma origem só em várias menores.
    //
    // somenteCampanha ignora o utm_campaing e usa só a coluna "campanha" —
    // o card "Origens dos leads" pediu isso porque o UTM às vezes vem
    // trocado entre médicos (herdado de outro anúncio no Kommo/Meta) e
    // misturava a contagem de uma origem na de outra.
    const origemBruto = somenteCampanha
      ? (lead.campanha || '').trim()
      : origemField(lead, modo, fallbackCampanha)
    const origem = origemBruto ? origemBruto.toUpperCase() : 'Sem origem'

    const pipeline = lead.pipeline_id || 'SEM PIPELINE'
    const status = lead.status_id || 'SEM STATUS'
    const chaveDetalhe = `${pipeline} | ${status}`

    if (!map[origem]) {
      map[origem] = {
        quantidade: 0,
        detalhes: {},
      }
    }

    map[origem].quantidade += 1
    map[origem].detalhes[chaveDetalhe] =
      (map[origem].detalhes[chaveDetalhe] || 0) + 1
  }

  return Object.entries(map)
    .map(([nome, item]) => ({
      nome,
      quantidade: item.quantidade,
      detalhes: Object.entries(item.detalhes)
        .map(([nome, quantidade]) => ({
          nome,
          quantidade,
        }))
        .sort((a, b) => b.quantidade - a.quantidade),
    }))
    .sort((a, b) => b.quantidade - a.quantidade)
}

// Formata um Date nos componentes locais (ano/mês/dia/hora...) como string
// "naive" (sem sufixo de fuso), igual ao formato que parseDateLocal() já
// assume ao interpretar os timestamps do Kommo. Não usar toISOString() aqui
// — ele converte pra UTC e deslocaria a janela.
function toNaiveIsoString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

// Janela seguraça (superset) que cobre todo intervalo de data que qualquer
// cálculo do arquivo possa consultar: período atual, período de comparação
// e a janela de "próxima semana" (usada por closest_task_at) — com 1 dia de
// folga em cada ponta. Qualquer inRange(...) existente continua rodando
// depois, sem mudança nenhuma — isso aqui só evita baixar o histórico
// inteiro quando só uma fatia pequena dele é usada.
function buildJanelaSegura(janelas: { start: Date; end: Date }[]) {
  const minTime = Math.min(...janelas.map((j) => j.start.getTime()))
  const maxTime = Math.max(...janelas.map((j) => j.end.getTime()))
  const umDiaMs = 24 * 60 * 60 * 1000
  return {
    min: toNaiveIsoString(new Date(minTime - umDiaMs)),
    max: toNaiveIsoString(new Date(maxTime + umDiaMs)),
  }
}

// Filtro OR do PostgREST: inclui o lead se QUALQUER UM dos 4 campos de data
// usados pelos cálculos (created_at, closed_at, scheduled_at,
// closest_task_at) cair dentro da janela segura. Como os filtros originais
// de cada métrica continuam intactos e rodam depois, esse pré-filtro só
// precisa ser um superconjunto — nunca pode excluir uma linha que algum
// inRange() mais adiante ainda vá usar.
function buildFiltroJanelaOr(min: string, max: string) {
  const campos = ['created_at', 'closed_at', 'scheduled_at', 'closest_task_at']
  const grupos = campos
    .map((campo) => `and(${campo}.gte.${min},${campo}.lte.${max})`)
    .join(',')
  return `or=(${grupos})`
}

async function fetchAllLeadsByPipeline(
  pipelineId: 'CONSULTA' | 'VENDAS' | 'REABORD',
  janelaFiltro?: string
) {
  let allData: Lead[] = []
  let from = 0
  const pageSize = 1000

  while (true) {

  const response = await fetch(
  `https://afxgfgvdmgxcvamginjc.supabase.co/rest/v1/leads?pipeline_id=eq.${pipelineId}${janelaFiltro ? `&${janelaFiltro}` : ''}&select=id,name,pipeline_id,status_id,faturamento,venda,created_at,updated_at,closed_at,closest_task_at,campanha,source,tag,medico,scheduled_at,Produto,Atendimento,Data_de_atendimento,Convenio,utm_campaing,utm_content&offset=${from}&limit=${pageSize}`,
  {
    headers: {
  apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}`,
  'Accept-Profile': 'kommo',
},
  }
)

if (!response.ok) {
  const errorText = await response.text()
  throw new Error(errorText)
}

const data = await response.json()

  if (!data || data.length === 0) break

  allData = allData.concat(data as Lead[])

  if (data.length < pageSize) break

  from += pageSize
}

  return allData
}

async function fetchNps() {
  const npsResponse = await fetch(
    'https://afxgfgvdmgxcvamginjc.supabase.co/rest/v1/nps?select=*',
    {
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}`,
        'Accept-Profile': 'kommo',
      },
    }
  )

  if (!npsResponse.ok) {
    const errorText = await npsResponse.text()
    throw new Error(errorText)
  }

  return npsResponse.json()
}

// kommo.amplimed: fonte única de dados de agenda do painel (substitui o
// kommo.noshow — tinha dado sobreposto e mais pobre, sem duração real do
// agendamento nem tempo de espera/atendimento). Alimenta tudo relacionado
// a agenda: atendimentos, no-show, cancelados, reagendados, capacidade
// estimada de cada médico e os tempos médios de espera/atendimento.
// Paginação sem ORDER BY pode repetir ou pular linhas entre uma página e outra
// (a tabela é atualizada o tempo todo). Ordenar pela chave do agendamento deixa
// a leitura estável.
const AMPLIMED_ORDEM = ['Cód paciente', 'Data e hora Agendada', 'Cód profissional', 'Cód proced']
  .map(encodeURIComponent)
  .join(',')

async function fetchAllAmplimed() {
  let amplimedData: any[] = []
  let from = 0
  const pageSize = 1000

  while (true) {
    const amplimedResponse = await fetch(
      `https://afxgfgvdmgxcvamginjc.supabase.co/rest/v1/amplimed?select=*&order=${AMPLIMED_ORDEM}&offset=${from}&limit=${pageSize}`,
      {
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}`,
          'Accept-Profile': 'kommo',
        },
      }
    )

    if (!amplimedResponse.ok) {
      const errorText = await amplimedResponse.text()
      throw new Error(errorText)
    }

    const page = await amplimedResponse.json()

    if (!page || page.length === 0) break

    amplimedData = amplimedData.concat(page)

    if (page.length < pageSize) break

    from += pageSize
  }

  return amplimedData
}

    export async function GET(req: Request) {
  try {
    const auth = await requireSession(req)
    if (!auth.ok) return auth.response

    const { searchParams } = new URL(req.url)

    const periodo = searchParams.get('periodo') || 'mes-atual'
    const segmento = searchParams.get('segmento') || 'geral'
    const customStart = searchParams.get('inicio') || ''
    const customEnd = searchParams.get('fim') || ''
    const compararInicio = searchParams.get('compararInicio') || ''
    const compararFim = searchParams.get('compararFim') || ''
    const origemModo =
      searchParams.get('origemModo') === 'anuncio' ? 'anuncio' : 'campanha'

    const cacheKey = JSON.stringify({
      periodo,
      segmento,
      customStart,
      customEnd,
      compararInicio,
      compararFim,
      origemModo,
    })

    const cached = getCachedResponse(cacheKey)
    if (cached) {
      return Response.json(cached)
    }

    const range = getGlobalRange(periodo, customStart, customEnd)
    const previousRange =
      compararInicio && compararFim
        ? {
            start: parseLocalDate(compararInicio),
            end: parseLocalDate(compararFim, true),
          }
        : getPreviousRange(periodo, range.start, range.end)
    const nextWeekRange = getNextWeekRangeSaturdayToFriday(new Date())

    // Superconjunto seguro de datas: cobre período atual + anterior + próxima
    // semana, com folga de 1 dia. Evita baixar o histórico inteiro de leads
    // a cada filtro, sem mudar nenhum cálculo (que continua filtrando de
    // novo, com precisão, em cima do que chega aqui). REABORD fica de fora
    // desse filtro de propósito: é pequeno (não é o gargalo) e a resposta
    // devolve reabordLeads inteiro, sem filtro de período, pra quem consome
    // esse campo direto.
    const janelaSegura = buildJanelaSegura([range, previousRange, nextWeekRange])
    const janelaFiltro = buildFiltroJanelaOr(janelaSegura.min, janelaSegura.max)

    const agora = agoraBrasilia()
    // Dias úteis decorridos no período selecionado (filtro do dashboard) —
    // base do "Ritmo" (R$/dia útil) dos cards Comercial I/II e III.
    const diasUteisRitmoPeriodo = countDiasUteisDecorridos(range.start, range.end, agora)
    const inicioNovembro = new Date(2026, 10, 1)
    const limiteNovembro = new Date(Math.min(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1).getTime(), new Date(2026, 11, 1).getTime()))

    const [consultaBase, vendasBase, reabordBase, npsData, amplimedData, campanhaMeta, realizadoNovembro] = await Promise.all([
      fetchAllLeadsByPipeline('CONSULTA', janelaFiltro),
      fetchAllLeadsByPipeline('VENDAS', janelaFiltro),
      fetchAllLeadsByPipeline('REABORD'),
      fetchNps(),
      fetchAllAmplimed(),
      // Meta de novembro (fixa) ou dezembro (ajustada pelo rollover de
      // novembro) do mês atual — mesma lógica usada nos avisos do Slack
      // (ver meta-dinamica.ts).
      calcularMetaDinamica(agora),
      // Faturado em novembro/2026 até agora (ou fechado, se já virou dezembro)
      // — usado só para ajustar a meta de dezembro em getMetaMensalVendas.
      calcularFaturamento(inicioNovembro.toISOString(), limiteNovembro.toISOString()),
    ])

    metaDezembroAjustada = Math.max(500000 + (1000000 - realizadoNovembro), 0)
    metaDiariaHojeDinamica = agora >= inicioNovembro && agora <= new Date(2026, 11, 18) ? campanhaMeta.metaDiaria : null

    const consultaLeads = filterBySegmento(
      consultaBase.filter((l) => normalize(l.pipeline_id) === 'CONSULTA'),
      segmento
    )

    // Leads de "complemento" (venda adicional em cima de um pacote já
    // vendido, ex: "COMPLEMENTO CLACS - ...") não devem contar em nenhuma
    // métrica de vendas — nem propostas, nem fechadas, nem valor, nem nos
    // cards por médico. Como vendasLeads alimenta tudo isso, filtrar aqui
    // já remove o complemento de toda a cadeia de uma vez. No Kommo o valor
    // do complemento já está somado no "Valor total" do lead original (o
    // complemento fica com valor 0), então só sai quem tem venda zerada —
    // um complemento com "Valor total" preenchido continua contando.
    const vendasLeads = filterBySegmento(
      vendasBase.filter(
        (l) =>
          normalize(l.pipeline_id) === 'VENDAS' &&
          !(
            normalize(l.name).includes('COMPLEMENTO') &&
            toNumber(l.venda) <= 0
          )
      ),
      segmento
    )

    const reabordLeads = filterBySegmento(
      reabordBase.filter((l) => normalize(l.pipeline_id) === 'REABORD'),
      segmento
    )

const tarefasProximaSemanaConsulta = consultaLeads.filter((l) => {
  const criadoNoPeriodo = inRange(
  parseDateLocal(l.created_at),
  range.start,
  range.end
)

  const tarefaNaProximaSemana = inRange(
    parseDateLocal(l.closest_task_at),
    nextWeekRange.start,
    nextWeekRange.end
  )

  return criadoNoPeriodo && tarefaNaProximaSemana
}).length

const tarefasProximaSemanaVendas = vendasLeads.filter((l) => {
  const criadoNoPeriodo = inRange(
    parseDateLocal(l.created_at),
    range.start,
    range.end
  )

  const tarefaNaProximaSemana = inRange(
    parseDateLocal(l.closest_task_at),
    nextWeekRange.start,
    nextWeekRange.end
  )

  return criadoNoPeriodo && tarefaNaProximaSemana
}).length

    // CONSULTA
    const consultaBasePeriodo = consultaLeads.filter((l) => {
  const criadoNoPeriodo = inRange(
    parseDateLocal(l.created_at),
    range.start,
    range.end
  )

  const tag = normalize(l.tag)

  return (
    criadoNoPeriodo &&
    !tag.includes('REGISTRO_VENDA')
  )
})

    // FILTRO NOVO - CAMPANHA SITE DR RODOLPHO
const leadsSiteRodolpho = consultaBasePeriodo.filter((l) => {
  const campanha = normalize(l.campanha)
  const tag = normalize(l.tag)
  const source = normalize(l.source)

  return (
    campanha.includes('SITE-ALTUUS') ||
    tag.includes('SITE-ALTUUS') ||
    source.includes('SITE-ALTUUS')
  )
})
console.log('SITE ALTUUS TOTAL:', leadsSiteRodolpho.length)

// AGRUPAR STATUS_ID
const statusSiteRodolpho: Record<string, number> = {}

leadsSiteRodolpho.forEach((l) => {
  const status = l.status_id || 'SEM STATUS'
  statusSiteRodolpho[status] = (statusSiteRodolpho[status] || 0) + 1
})
    const totalEntradas = consultaBasePeriodo.length 

    const consultaBasePeriodoAnterior = consultaLeads.filter((l) => {
  const criadoNoPeriodoAnterior = inRange(
    parseDateLocal(l.created_at),
    previousRange.start,
    previousRange.end
  )

  const tag = normalize(l.tag)

  return (
    criadoNoPeriodoAnterior &&
    !tag.includes('REGISTRO_VENDA')
  )
})

const totalEntradasAnterior = consultaBasePeriodoAnterior.length

const naoQualificadosAnterior = consultaBasePeriodoAnterior.filter((l) =>
  statusIs(l, 'PERDEU [NÃO QUALIFICADO]')
).length

const leadsAceitosAnterior =
  totalEntradasAnterior - naoQualificadosAnterior

const leadAAnterior = consultaBasePeriodoAnterior.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]') && normalize(l.tag).includes('LEAD A')
).length

const leadBAnterior = consultaBasePeriodoAnterior.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]') && normalize(l.tag).includes('LEAD B')
).length

const leadCAnterior = consultaBasePeriodoAnterior.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]') && normalize(l.tag).includes('LEAD C')
).length

const leadDAnterior = consultaBasePeriodoAnterior.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]') && normalize(l.tag).includes('LEAD D')
).length

const convertidosAnterior = consultaLeads.filter((l) => {
  return (
    inRange(parseDateLocal(l.created_at), previousRange.start, previousRange.end) &&
    (
      statusIs(l, 'AGENDADO') ||
      statusIs(l, 'GANHOU')
    )
  )
}).length

    const naoQualificados = consultaBasePeriodo.filter((l) =>
      statusIs(l, 'PERDEU [NÃO QUALIFICADO]')
    ).length

    const leadsAceitos = totalEntradas - naoQualificados

    // Status "não qualificado" tem prioridade sobre a tag: um lead que virou
    // PERDEU [NÃO QUALIFICADO] não conta mais em nenhuma classificação por
    // tag (A/B/C/D ou primeira mensagem), mesmo mantendo a tag antiga —
    // senão o mesmo lead aparece em duas colunas do card ao mesmo tempo.
    const leadA = consultaBasePeriodo.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]') && normalize(l.tag).includes('LEAD A')
).length

const leadB = consultaBasePeriodo.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]') && normalize(l.tag).includes('LEAD B')
).length

const leadC = consultaBasePeriodo.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]') && normalize(l.tag).includes('LEAD C')
).length

const leadD = consultaBasePeriodo.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]') && normalize(l.tag).includes('LEAD D')
).length

// Leads com a tag PRIMEIRA MENSAGEM que ainda não avançaram pra nenhuma
// classificação de lead (A/B/C/D) — se já tem A/B/C/D, não conta mais como
// "parado na primeira mensagem", já foi qualificado. Também exclui quem já
// virou PERDEU [NÃO QUALIFICADO] pelo mesmo motivo do bloco acima.
const leadsPrimeiraMensagem = consultaBasePeriodo.filter((l) => {
  if (statusIs(l, 'PERDEU [NÃO QUALIFICADO]')) return false

  const tag = normalize(l.tag)
  const temPrimeiraMensagem = tag.includes('PRIMEIRA MENSAGEM')
  const temLeadGrade =
    tag.includes('LEAD A') ||
    tag.includes('LEAD B') ||
    tag.includes('LEAD C') ||
    tag.includes('LEAD D')

  return temPrimeiraMensagem && !temLeadGrade
})

// somenteCampanha=true pra bater com os nomes de "origens" (card Origens
// dos leads) — senão um lead com UTM trocado cairia num bucket de nome
// diferente aqui e o "X parados na 1ª mensagem" não encontrava o par certo.
const origensPrimeiraMensagem = buildOrigens(leadsPrimeiraMensagem, origemModo, true, true)

    const convertidos = consultaLeads.filter((l) => {
  return (
    inRange(parseDateLocal(l.created_at), range.start, range.end) &&
    (
      statusIs(l, 'AGENDADO') ||
      statusIs(l, 'GANHOU')
    )
  )
}).length

    // Mesmo cálculo de "convertidos" acima, mas restrito a leads com a tag
    // A/B/C/D correspondente — alimenta o "Convertido" filtrado do card
    // "Leads aceitos (SAL)" quando o usuário seleciona uma tag específica.
    function convertidosComTag(tag: string) {
      return consultaLeads.filter((l) => {
        return (
          inRange(parseDateLocal(l.created_at), range.start, range.end) &&
          (statusIs(l, 'AGENDADO') || statusIs(l, 'GANHOU')) &&
          normalize(l.tag).includes(tag)
        )
      }).length
    }

    const convertidoLeadA = convertidosComTag('LEAD A')
    const convertidoLeadB = convertidosComTag('LEAD B')
    const convertidoLeadC = convertidosComTag('LEAD C')
    const convertidoLeadD = convertidosComTag('LEAD D')

    const agendadosLeadsPeriodo = consultaLeads.filter((l) => {
  return (
    statusIs(l, 'AGENDADO') &&
    inRange(parseDateLocal(l.scheduled_at), range.start, range.end)
  )
})

const agendadosFunil = agendadosLeadsPeriodo.length

   const consultaGanhosLeads = consultaLeads.filter((l) => {
  return (
    statusIs(l, 'GANHOU') &&
    inRange(parseDateLocal(l.closed_at), range.start, range.end)
  )
})

    const quantidadeConsulta = consultaGanhosLeads.length
    const valorTotalConsulta = consultaGanhosLeads.reduce(
      (acc, l) => acc + toNumber(l.faturamento),
      0
    )

    const ticketMedioConsulta =
      quantidadeConsulta > 0 ? valorTotalConsulta / quantidadeConsulta : 0

    const ritmoConsulta =
      diasUteisRitmoPeriodo > 0 ? valorTotalConsulta / diasUteisRitmoPeriodo : 0

   const campanhasConsultaMap: Record<
  string,
  {
    qtd: number
    valor: number
    detalhes: {
      medico: string
      atendimento: string
      convenio: string
      valor: number
    }[]
  }
> = {}

consultaGanhosLeads.forEach((lead) => {
  const campanha = normalizeCampaignName(origemField(lead, origemModo))
  const valorConsulta = toNumber(lead.faturamento)

  if (valorConsulta <= 0) return

  if (!campanhasConsultaMap[campanha]) {
    campanhasConsultaMap[campanha] = {
      qtd: 0,
      valor: 0,
      detalhes: [],
    }
  }

  campanhasConsultaMap[campanha].qtd += 1
  campanhasConsultaMap[campanha].valor += valorConsulta

  campanhasConsultaMap[campanha].detalhes.push({
    medico: lead.medico || 'Sem médico',
    atendimento: lead.Atendimento || 'Sem atendimento',
    convenio: lead.Convenio || 'Particular',
    valor: valorConsulta,
  })
})

const valorTotalCampanhasConsulta = Object.values(campanhasConsultaMap).reduce(
  (acc, item) => acc + item.valor,
  0
)

const campanhasConsulta = Object.entries(campanhasConsultaMap)
  .map(([nome, item]) => ({
    nome,
    qtd: item.qtd,
    valor: item.valor,
    percentual:
      valorTotalCampanhasConsulta > 0
        ? (item.valor / valorTotalCampanhasConsulta) * 100
        : 0,
    detalhes: item.detalhes,
  }))
  .sort((a, b) => b.valor - a.valor)

    const funil = {
      entrada: totalEntradas,
      primeiroContato: consultaBasePeriodo.filter((l) =>
        statusIs(l, '1º CONTATO')
      ).length,
      formulario: consultaBasePeriodo.filter((l) =>
        statusIs(l, 'FORMULÁRIO [CAMPANHA]')
      ).length,
      followUp: consultaBasePeriodo.filter((l) =>
        statusIs(l, 'FOLLOW-UP [S/ RESPOSTA]')
      ).length,
      naoQualificado: naoQualificados,
      qualificado: consultaBasePeriodo.filter((l) =>
        statusIs(l, 'LEAD QUALIFICADO [SAL]')
      ).length,
      agendado: agendadosFunil,
      ganhou: consultaBasePeriodo.filter((l) =>
        statusIs(l, 'GANHOU')
      ).length,
      perdeu: consultaBasePeriodo.filter((l) =>
        statusIs(l, 'PERDEU')
      ).length,
    }

    // VENDAS
    
    const propostasEnviadasLeads = vendasLeads.filter((l) =>
      inRange(parseDateLocal(l.created_at), range.start, range.end)
    )

    const hoje = new Date()
const seteDiasAtras = new Date()
seteDiasAtras.setDate(hoje.getDate() - 7)

const leadsParadosVendas = vendasLeads.filter((l) => {
  const criadoNoPeriodo = inRange(
    parseDateLocal(l.created_at),
    range.start,
    range.end
  )

  const criadoHaMaisDe7Dias =
    parseDateLocal(l.created_at) !== null &&
    parseDateLocal(l.created_at)! <= seteDiasAtras

  return (
    criadoNoPeriodo &&
    criadoHaMaisDe7Dias &&
    statusIs(l, 'ORÇAMENTO ENTREGUE')
  )
}).length

    // Considera "proposta enviada" todo lead criado no período que tenha
    // venda OU faturamento preenchidos: usa o campo venda quando ele estiver
    // preenchido (mesmo que faturamento também esteja) e só recorre a
    // faturamento quando venda não estiver preenchido.
    const propostasEnviadas = propostasEnviadasLeads.filter((l) => {
  return toNumber(l.venda) > 0 || toNumber(l.faturamento) > 0
}).length

    const propostasFechadasLeads = vendasLeads.filter((l) => {
      return (
        statusIs(l, 'VENDA GANHA') &&
        toNumber(l.venda) > 0 &&
        inRange(parseDateLocal(l.closed_at), range.start, range.end)
      )
    })

    const cicloVendaDiasLista = propostasFechadasLeads
      .map((l) => {
        const inicio = parseDateLocal(l.created_at)
        const fim = parseDateLocal(l.closed_at)

        if (!inicio || !fim) return null

        const dias = (fim.getTime() - inicio.getTime()) / (1000 * 60 * 60 * 24)

        return dias >= 0 ? dias : null
      })
      .filter((d): d is number => d !== null)

    const cicloVendaDias =
      cicloVendaDiasLista.length > 0
        ? cicloVendaDiasLista.reduce((acc, d) => acc + d, 0) / cicloVendaDiasLista.length
        : 0

    const produtosMap: Record<string, { qtd: number; valor: number }> = {}
    const campanhasMap: Record<
  string,
  {
    qtd: number
    valor: number
    detalhes: {
      medico: string
      produto: string
      valor: number
    }[]
  }
> = {}

    const medicosMap: Record<
  string,
  {
    valor: number
    qtd: number
    produtos: Record<string, { qtd: number; valor: number }>
  }
> = {
  'DR. RODOLPHO REIS': { valor: 0, qtd: 0, produtos: {} },
  'DRA. CLAUDIA LAMEIRA': { valor: 0, qtd: 0, produtos: {} },
  'DR. BRENO PITANGUI': { valor: 0, qtd: 0, produtos: {} },
  'DRA. CATHARINA HOFF': { valor: 0, qtd: 0, produtos: {} },
  'DRA. KENIA': { valor: 0, qtd: 0, produtos: {} },
  'DRA. ALBA GODOY': { valor: 0, qtd: 0, produtos: {} },
}

// O Dr. Rodolpho pediu pra CRIO (CRIOESCLEROTERAPIA) não contar nas métricas
// dele nos cards de médico (propostas, fechadas, consolidado, ticket médio,
// conversão) — nem no card em si nem no cálculo. Não afeta outros médicos.
function ehVendaCrioDoRodolpho(medico: string, produtoRaw: unknown) {
  if (medico !== 'DR. RODOLPHO REIS') return false
  return normalize(produtoRaw).includes('CRIO')
}

const propostasPorMedicoMap: Record<string, number> = {
  'DR. RODOLPHO REIS': 0,
  'DRA. CLAUDIA LAMEIRA': 0,
  'DR. BRENO PITANGUI': 0,
  'DRA. CATHARINA HOFF': 0,
  'DRA. KENIA': 0,
  'DRA. ALBA GODOY': 0,
}

vendasLeads
  .filter((l) => inRange(parseDateLocal(l.created_at), range.start, range.end))
  .forEach((lead) => {
    const medicoRaw = (lead.medico || '').trim() || 'Sem médico'
    const medicoNorm = normalize(medicoRaw)
    const medico = medicoNorm.includes('RODOLPHO')
      ? 'DR. RODOLPHO REIS'
      : medicoNorm.includes('CLAUDIA')
      ? 'DRA. CLAUDIA LAMEIRA'
      : medicoNorm.includes('BRENO')
      ? 'DR. BRENO PITANGUI'
      : medicoRaw

    if (ehVendaCrioDoRodolpho(medico, lead.Produto)) return

    propostasPorMedicoMap[medico] = (propostasPorMedicoMap[medico] || 0) + 1
  })

vendasLeads
  .filter((l) =>
    // Match exato com "VENDA GANHA" (não um includes('GANHA') solto) pra
    // não ter chance nenhuma de misturar com o status "GANHOU" do funil de
    // Consulta — são conceitos diferentes (venda fechada vs consulta
    // realizada) e cada um já usa seu próprio campo (venda vs faturamento).
    statusIs(l, 'VENDA GANHA') &&
    toNumber(l.venda) > 0 &&
    inRange(parseDateLocal(l.closed_at), range.start, range.end)
  )
  .forEach((lead) => {
  const medicoRaw = (lead.medico || '').trim() || 'Sem médico'
  const medicoNorm = normalize(medicoRaw)
  const medico = medicoNorm.includes('RODOLPHO')
    ? 'DR. RODOLPHO REIS'
    : medicoNorm.includes('CLAUDIA')
    ? 'DRA. CLAUDIA LAMEIRA'
    : medicoNorm.includes('BRENO')
    ? 'DR. BRENO PITANGUI'
    : medicoRaw
  const valorVenda = toNumber(lead.venda)
  const produtosRaw = lead.Produto

  const produtos = Array.isArray(produtosRaw)
    ? produtosRaw
    : String(produtosRaw || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)

  if (valorVenda <= 0) return
  if (ehVendaCrioDoRodolpho(medico, produtosRaw)) return

  if (!medicosMap[medico]) {
    medicosMap[medico] = {
      valor: 0,
      qtd: 0,
      produtos: {},
    }
  }

  medicosMap[medico].valor += valorVenda
  medicosMap[medico].qtd += 1

  produtos.forEach((produto) => {
    if (!medicosMap[medico].produtos[produto]) {
      medicosMap[medico].produtos[produto] = { qtd: 0, valor: 0 }
    }

    medicosMap[medico].produtos[produto].qtd += 1
    medicosMap[medico].produtos[produto].valor += valorVenda / produtos.length
  })
})

const vendasPorMedico = Object.entries(medicosMap)
  .map(([nome, item]) => {
  const meta = getMetaMedico(nome, periodo, range.start, range.end)

  const percentual = meta > 0 ? item.valor / meta : 0
  const propostasEnviadas = propostasPorMedicoMap[nome] || 0

  return {
    nome,
    valor: item.valor,
    meta,
    percentual,
    propostasEnviadas,
    vendasFechadas: item.qtd,
    // Taxa de conversão do próprio médico: das propostas que ele enviou
    // no período, quantas viraram venda fechada.
    taxaConversao:
      propostasEnviadas > 0 ? (item.qtd / propostasEnviadas) * 100 : 0,
    produtos: Object.entries(item.produtos)
      .map(([produto, dado]) => ({
        produto,
        qtd: dado.qtd,
        valor: dado.valor,
      }))
      .sort((a, b) => b.qtd - a.qtd),
  }
})
  .sort((a, b) => b.valor - a.valor)

  // Percentual de cada médico sobre a meta geral do mês. A partir de
  // setembro/2026 (junto com a meta geral indo pra R$ 1.000.000), a divisão
  // passou a incluir mais médicos com percentuais novos; antes disso valia
  // a divisão antiga (só Rodolpho/Claudia/Breno tinham meta). `mes` é
  // 0-indexado (padrão JS Date), mesmo corte usado em getMetaMensalVendas.
  function getPercentualMedico(nomeNorm: string, ano: number, mes: number) {
    const CORTE_ANO = 2026
    const CORTE_MES = 8 // setembro
    const usaDivisaoNova = ano > CORTE_ANO || (ano === CORTE_ANO && mes >= CORTE_MES)

    if (usaDivisaoNova) {
      if (nomeNorm.includes('RODOLPHO')) return 0.40
      if (nomeNorm.includes('BRENO')) return 0.35
      if (nomeNorm.includes('CATHARINA')) return 0.10
      if (nomeNorm.includes('CLAUDIA')) return 0.08
      if (nomeNorm.includes('KENIA')) return 0.06
      if (nomeNorm.includes('ALBA')) return 0.01
      return 0
    }

    if (nomeNorm.includes('RODOLPHO')) return 0.45
    if (nomeNorm.includes('CLAUDIA')) return 0.10
    if (nomeNorm.includes('BRENO')) return 0.45

    return 0
  }

  function getMetaMedico(nome: string, periodo: string, start: Date, end: Date) {
  const nomeNorm = normalize(nome)

  const metaGeral = getMetaVendas(periodo, start, end)
  const startDay = startOfDay(start)
  const percentual = getPercentualMedico(nomeNorm, startDay.getFullYear(), startDay.getMonth())

  return metaGeral * percentual
}

propostasFechadasLeads.forEach((lead) => {
  const valorVenda = toNumber(lead.venda)
  const campanha = normalizeCampaignName(origemField(lead, origemModo))
  const produtosRaw = lead.Produto

  const produtos = Array.isArray(produtosRaw)
    ? produtosRaw
    : String(produtosRaw || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)

  const produtoPrincipal =
    produtos.length > 0 ? produtos.join(', ') : 'Sem produto'
    
    produtos.forEach((produto) => {
  if (!produtosMap[produto]) {
    produtosMap[produto] = {
      qtd: 0,
      valor: 0,
    }
  }

  produtosMap[produto].qtd += 1
  produtosMap[produto].valor += valorVenda / produtos.length
})

  if (valorVenda <= 0) return

  if (!campanhasMap[campanha]) {
    campanhasMap[campanha] = {
      qtd: 0,
      valor: 0,
      detalhes: [],
    }
  }

  campanhasMap[campanha].qtd += 1
  campanhasMap[campanha].valor += valorVenda

  campanhasMap[campanha].detalhes.push({
    medico: lead.medico || 'Sem médico',
    produto: produtoPrincipal,
    valor: valorVenda,
  })
})


const valorTotalProdutos = Object.values(produtosMap).reduce(
  (acc, item) => acc + item.valor,
  0
)

const produtosVendidos = Object.entries(produtosMap)
  .map(([nome, item]) => ({
    nome,
    qtd: item.qtd,
    valor: item.valor,
    percentual: valorTotalProdutos > 0 ? (item.valor / valorTotalProdutos) * 100 : 0,
  }))
  .sort((a, b) => b.valor - a.valor)

const valorTotalCampanhas = Object.values(campanhasMap).reduce(
  (acc, item) => acc + item.valor,
  0
)
const campanhasVendidas = Object.entries(campanhasMap)
  .map(([nome, item]) => ({
    nome,
    qtd: item.qtd,
    valor: item.valor,
    percentual:
      valorTotalCampanhas > 0 ? (item.valor / valorTotalCampanhas) * 100 : 0,
    detalhes: item.detalhes,
  }))
  .sort((a, b) => b.valor - a.valor)
    const propostasFechadas = propostasFechadasLeads.length

    const valorTotalVendas = propostasFechadasLeads.reduce(
      (acc, l) => acc + toNumber(l.venda),
      0
    )

    const ticketMedioVendas =
      propostasFechadas > 0 ? valorTotalVendas / propostasFechadas : 0

    const ritmoVendas =
      diasUteisRitmoPeriodo > 0 ? valorTotalVendas / diasUteisRitmoPeriodo : 0

      const consultaGanhosAnterior = consultaLeads.filter((l) => {
  return (
    statusIs(l, 'GANHOU') &&
    inRange(parseDateLocal(l.closed_at), previousRange.start, previousRange.end)
  )
})

const quantidadeAnterior = consultaGanhosAnterior.length

const valorAnterior = consultaGanhosAnterior.reduce(
  (acc, l) => acc + toNumber(l.faturamento),
  0
)

const ticketAnterior =
  quantidadeAnterior > 0 ? valorAnterior / quantidadeAnterior : 0

const procedimentosGanhosAnterior = vendasLeads.filter((l) => {
  return (
    statusIs(l, 'VENDA GANHA') &&
    toNumber(l.venda) > 0 &&
    inRange(parseDateLocal(l.closed_at), previousRange.start, previousRange.end)
  )
})

const quantidadeAnteriorProcedimentos = procedimentosGanhosAnterior.length

const valorAnteriorProcedimentos = procedimentosGanhosAnterior.reduce(
  (acc, l) => acc + toNumber(l.venda),
  0
)

const ticketAnteriorProcedimentos =
  quantidadeAnteriorProcedimentos > 0
    ? valorAnteriorProcedimentos / quantidadeAnteriorProcedimentos
    : 0

const reabordAnterior = reabordLeads.filter((l) => {
  return (
    statusIs(l, 'FECHADO (GANHO)') &&
    inRange(parseDateLocal(l.closed_at), previousRange.start, previousRange.end)
  )
})

const quantidadeAnteriorReabord = reabordAnterior.length

const valorAnteriorReabord = reabordAnterior.reduce(
  (acc, l) => acc + toNumber(l.faturamento),
  0
)

const ticketAnteriorReabord =
  quantidadeAnteriorReabord > 0
    ? valorAnteriorReabord / quantidadeAnteriorReabord
    : 0

const quantidadeAnteriorConsolidado =
  quantidadeAnterior + quantidadeAnteriorReabord + quantidadeAnteriorProcedimentos

const valorAnteriorConsolidado =
  valorAnterior + valorAnteriorReabord + valorAnteriorProcedimentos

const ticketAnteriorConsolidado =
  quantidadeAnteriorConsolidado > 0
    ? valorAnteriorConsolidado / quantidadeAnteriorConsolidado
    : 0
    const vendasPeriodoAnterior = vendasLeads.filter((l) =>
  inRange(parseDateLocal(l.created_at), previousRange.start, previousRange.end)
)

const orcamentosAnterior = vendasPeriodoAnterior.filter((l) =>
  statusIs(l, 'ORÇAMENTO ENTREGUE')
).length

// Mesmo critério de "propostasEnviadas" (venda OU faturamento preenchidos,
// priorizando venda), só que aplicado ao período anterior — precisa bater
// com o critério do valor atual, não com o de orcamentosAnterior (status
// "ORÇAMENTO ENTREGUE"), senão o "ant." mostrado na comparação não
// corresponde ao mesmo período filtrado sozinho.
const propostasEnviadasAnterior = vendasPeriodoAnterior.filter((l) =>
  toNumber(l.venda) > 0 || toNumber(l.faturamento) > 0
).length

const negociacaoAnterior =
  vendasPeriodoAnterior.filter((l) =>
    statusIs(l, 'SOLICITAÇÃO DE CIRURGIA')
  ).length +
  vendasPeriodoAnterior.filter((l) =>
    statusIs(l, 'MARCADO')
  ).length

const ganhasAnterior = vendasPeriodoAnterior.filter((l) =>
  statusIs(l, 'VENDA GANHA')
).length

const perdidasAnterior = vendasPeriodoAnterior.filter((l) =>
  statusIs(l, 'VENDA PERDIDA')
).length

const conversaoAnterior = safePercent(
  ganhasAnterior,
  vendasPeriodoAnterior.length
)

const valorAnteriorVendas = vendasLeads
  .filter((l) =>
    statusIs(l, 'VENDA GANHA') &&
    inRange(parseDateLocal(l.closed_at), previousRange.start, previousRange.end)
  )
  .reduce((acc, l) => acc + toNumber(l.venda), 0)

const ticketAnteriorVendas =
  ganhasAnterior > 0
    ? valorAnteriorVendas / ganhasAnterior
    : 0
    const vendaPerdidaLeads = vendasLeads.filter((l) =>
      statusIs(l, 'VENDA PERDIDA') &&
      inRange(parseDateLocal(l.closed_at), range.start, range.end)
    )

    const propostasFechadasPercent = safePercent(
      propostasFechadasLeads.length,
      propostasEnviadas
    )
    const metaValorTotalVendas = getMetaVendas(periodo, range.start, range.end)

    const funilVendas = {
      total: propostasEnviadasLeads.length,
      orcamentoEntregue: propostasEnviadasLeads.length,
      solicitacaoCirurgia: propostasEnviadasLeads.filter((l) =>
        statusIs(l, 'SOLICITAÇÃO DE CIRURGIA')
      ).length,
      marcado: propostasEnviadasLeads.filter((l) =>
        statusIs(l, 'MARCADO')
      ).length,
      vendaGanha: propostasFechadasLeads.length,
      vendaPerdida: vendaPerdidaLeads.length,
    }

    // REABORD
    const reabordCriadasPeriodo = reabordLeads.filter((l) =>
      inRange(parseDateLocal(l.created_at), range.start, range.end)
    )

   const reabordTags = reabordCriadasPeriodo.filter(
  (l) => normalize(l.pipeline_id) === 'REABORD'
)

const emConversa = reabordTags.filter((l) => {
  const tag = normalize(l.tag)

  return (
    tag.includes('EM CONVERSA') &&
    !tag.includes('SEM CONVERSA')
  )
}).length

const semConversa = reabordTags.filter((l) => {
  const tag = normalize(l.tag)

  return tag.includes('SEM CONVERSA')
}).length

const reabordFechadoGanho = reabordLeads.filter((l) =>
  statusIs(l, 'FECHADO (GANHO)') &&
  inRange(parseDateLocal(l.closed_at), range.start, range.end)
)

const quantidadeReabord = reabordFechadoGanho.length

const valorTotalReabord = reabordFechadoGanho.reduce(
  (acc, l) => acc + toNumber(l.faturamento),
  0
)

const ticketMedioReabord =
  quantidadeReabord > 0
    ? valorTotalReabord / quantidadeReabord
    : 0
    
    const funilReabord = {
      total: reabordCriadasPeriodo.length,
      contato: reabordCriadasPeriodo.filter((l) => statusIs(l, 'CONTATO')).length,
      oferta: reabordCriadasPeriodo.filter((l) => statusIs(l, 'OFERTA')).length,
      agendado: reabordLeads.filter((l) =>
  statusIs(l, 'AGENDADO') &&
  inRange(parseDateLocal(l.scheduled_at), range.start, range.end)
).length,

      fechadoGanho: reabordCriadasPeriodo.filter((l) =>
        statusIs(l, 'FECHADO (GANHO)')
      ).length,
      fechadoPerdido: reabordCriadasPeriodo.filter((l) =>
        statusIs(l, 'FECHADO (PERDIDO)')
      ).length,
      emConversa,
      semConversa,
    }



    const consolidadoQtdVendas =
  quantidadeConsulta + quantidadeReabord + propostasFechadas

const consolidadoValorVendas =
  valorTotalConsulta + valorTotalReabord + valorTotalVendas

const consolidadoTicketMedio =
  consolidadoQtdVendas > 0
    ? consolidadoValorVendas / consolidadoQtdVendas
    : 0

// Meta de ticket médio do Consolidado: em vez de um valor fixo, é a meta
// geral de vendas do período (já ajustada ao filtro selecionado) dividida
// pela quantidade de vendas já feitas — ou seja, "quanto cada venda já
// fechada precisaria valer, em média, pra essas vendas sozinhas baterem a
// meta do período". Sem vendas no período ainda, cai no valor fixo antigo
// (META_TICKET_MEDIO) só pra não dividir por zero.
const metaTicketMedioConsolidado =
  consolidadoQtdVendas > 0
    ? metaValorTotalVendas / consolidadoQtdVendas
    : META_TICKET_MEDIO

    const evolucaoDiaria = buildEvolucaoDiaria(
      vendasLeads,
      consultaBasePeriodo,
      range
    )

    const origens = buildOrigens(consultaBasePeriodo, origemModo, true, true)

    const leadsEntrada = consultaBasePeriodo

const leadsNaoQualificados = consultaBasePeriodo.filter((l) =>
  statusIs(l, 'PERDEU [NÃO QUALIFICADO]')
)

const leadsQualificados = leadsEntrada.filter((l) =>
  !statusIs(l, 'PERDEU [NÃO QUALIFICADO]')
)
const leadsQualificadosA = leadsQualificados.filter((l) =>
  normalize(l.tag).includes('LEAD A')
)

const leadsQualificadosB = leadsQualificados.filter((l) =>
  normalize(l.tag).includes('LEAD B')
)

const leadsQualificadosC = leadsQualificados.filter((l) =>
  normalize(l.tag).includes('LEAD C')
)

const leadsQualificadosD = leadsQualificados.filter((l) =>
  normalize(l.tag).includes('LEAD D')
)

const origensQualificadosPorTag = {
  todas: buildOrigens(leadsQualificados, origemModo),
  A: buildOrigens(leadsQualificadosA, origemModo),
  B: buildOrigens(leadsQualificadosB, origemModo),
  C: buildOrigens(leadsQualificadosC, origemModo),
  D: buildOrigens(leadsQualificadosD, origemModo),
}

const leadsAgendados = agendadosLeadsPeriodo

const origensVendaConsulta = campanhasConsulta

const origensPropostasFechadas = campanhasVendidas

  const npsFiltrado = (npsData || []).filter((item: any) => {
  return inRange(
    parseDateLocal(String(item.id)),
    range.start,
    range.end
  )
})

const npsGoogle = npsFiltrado.reduce((total: number, item: any) => {
  return total + toNumber(item.quantidade)
}, 0)

const metaNpsGoogle = getMetaNps(range.start, range.end)
const npsGooglePercent = safePercent(npsGoogle, metaNpsGoogle)

// Segue com o nome "noShowFiltrado" (e os outros nomes de variável
// derivados dele mais abaixo) por conveniência — evita renomear dezenas de
// referências espalhadas pelo arquivo — mas a fonte agora é
// kommo.amplimed, não kommo.noshow.
const noShowFiltrado = (amplimedData || []).filter((item: any) => {
  const data = parseDataAmplimed(item['Data e hora Agendada'])

  if (!inRange(data, range.start, range.end)) return false

  if (segmento === 'geral') return true

  const profissional = normalize(item['Profissional'])

  if (segmento === 'vascular') {
    return MEDICOS_VASCULAR.some((m) =>
      profissional.includes(normalize(m).split(' ')[1])
    )
  }

  if (segmento === 'emagrecimento') {
    return MEDICOS_EMAGRECIMENTO.some((m) =>
      profissional.includes(normalize(m).split(' ')[1])
    )
  }

  return true
})

const totalNoShow = noShowFiltrado.filter((item: any) => {
  const status = normalize(item['Status'])

  return (
    status.includes('NAO COMPARECEU') ||
    status.includes('NO SHOW') ||
    status.includes('NCOMPARECEU') ||
    status.includes('N COMPARECEU')
  )
}).length

const totalFinalizados = noShowFiltrado.filter((item: any) =>
  normalize(item['Status']).includes('FINALIZADO')
).length

const totalAtendimentos = totalFinalizados + totalNoShow

const noShowFiltradoAnterior = (amplimedData || []).filter((item: any) => {
  const data = parseDataAmplimed(item['Data e hora Agendada'])

  if (!inRange(data, previousRange.start, previousRange.end)) return false

  if (segmento === 'geral') return true

  const profissional = normalize(item['Profissional'])

  if (segmento === 'vascular') {
    return MEDICOS_VASCULAR.some((m) =>
      profissional.includes(normalize(m).split(' ')[1])
    )
  }

  if (segmento === 'emagrecimento') {
    return MEDICOS_EMAGRECIMENTO.some((m) =>
      profissional.includes(normalize(m).split(' ')[1])
    )
  }

  return true
})

const consultasProcedimentosAnterior = [
  'COMBO LIPEDEMA',
  'COMBO VASCULAR',
  'COMBO VASCULAR CLINICA',
  'CONSULTA',
  'CONSULTA - LIPEDEMA',
  'CONSULTA - VASCULAR',
  'CONSULTA DE 1ª VEZ',
  'CONSULTA EM CONSULTÓRIO',
]

const totalPrimeiraVezAnterior = noShowFiltradoAnterior.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])

  if (!status.includes('FINALIZADO')) return false
  if (!procedimento) return false

  return consultasProcedimentosAnterior.some((consulta) =>
    procedimento.includes(normalize(consulta))
  )
}).length

const totalNoShowAnterior = noShowFiltradoAnterior.filter((item: any) => {
  const status = normalize(item['Status'])

  return (
    status.includes('NAO COMPARECEU') ||
    status.includes('NO SHOW') ||
    status.includes('NCOMPARECEU') ||
    status.includes('N COMPARECEU')
  )
}).length

const totalFinalizadosAnterior = noShowFiltradoAnterior.filter((item: any) =>
  normalize(item['Status']).includes('FINALIZADO')
).length

const noShowPercent = safePercent(totalNoShow, totalAtendimentos)

const metaNoShowPercent = 10

const metaNoShowQuantidade = Math.round(
  totalAtendimentos * 0.1
)

function medicoKey(nome: unknown) {
  const n = normalize(nome)

  if (n.includes('RODOLPHO')) return 'DR. RODOLPHO REIS'
  if (n.includes('CLAUDIA')) return 'DRA. CLAUDIA LAMEIRA'
  if (n.includes('BRENO')) return 'DR. BRENO PITANGUI'
  if (n.includes('CATHARINA')) return 'DRA. CATHARINA HOFF'
  if (n.includes('KENIA')) return 'DRA. KENIA'
  // "Profissional" no amplimed tem várias grafias pra mesma pessoa (ex:
  // "alba", "Alba Gogoy", "Dra. Alba Almeida Rodrigues de Godoy") — sem
  // canonizar, cada variante virava um card de médico duplicado.
  if (n.includes('ALBA')) return 'DRA. ALBA GODOY'
  if (n.includes('JOANA')) return 'NUTRICIONISTA JOANA GUARANYS'

  return n || 'SEM MÉDICO'
}

const medicosPermitidos: string[] =
  segmento === 'vascular'
    ? MEDICOS_VASCULAR
    : segmento === 'emagrecimento'
    ? MEDICOS_EMAGRECIMENTO
    : Array.from(
        new Set<string>([
          ...MEDICOS_VASCULAR,
          ...MEDICOS_EMAGRECIMENTO,
          ...noShowFiltrado.map((item: any) =>
            medicoKey(item['Profissional'] || item.medico)
          ),
          ...consultaGanhosLeads.map((lead) =>
            medicoKey(lead.medico)
          ),
        ])
      )


// Capacidade diária estimada de cada médico, calculada a partir de
// kommo.amplimed (não do noshow) — essa tabela tem "Duração agen(min)", a
// duração real de cada agendamento, o que o noshow não tinha. Não existe
// no banco nenhum dado de "vagas disponíveis" ou horário configurado por
// médico, então a capacidade continua sendo um proxy pelo pico real
// observado, mas agora ponderado pelo tempo de cada atendimento — uma
// cirurgia de 150min não conta igual a uma consulta de 20min.
//
// 1) Acha o dia mais cheio do médico (maior soma de minutos agendados,
//    olhando todo o histórico disponível em amplimed).
// 2) Divide esse pico (em minutos) pela duração média dos atendimentos
//    dele, pra converter de volta pra uma "quantidade de atendimentos"
//    comparável com o número real de atendimentos do período (que também
//    vem de kommo.amplimed).
function getCapacidadeDiariaEstimada(med: string) {
  const minutosPorDia: Record<string, number> = {}
  let somaDuracoes = 0
  let qtdDuracoes = 0

  ;(amplimedData || []).forEach((item: any) => {
    const profissional = normalize(item['Profissional'])
    if (!profissional.includes(med.split(' ')[1] || med)) return

    if (!normalize(item['Status']).includes('FINALIZADO')) return

    const duracao = toNumber(item['Duração agen(min)'])
    if (duracao <= 0) return

    const data = parseDataAmplimed(item['Data e hora Agendada'])
    if (!data) return

    const chave = `${data.getFullYear()}-${data.getMonth()}-${data.getDate()}`
    minutosPorDia[chave] = (minutosPorDia[chave] || 0) + duracao

    somaDuracoes += duracao
    qtdDuracoes += 1
  })

  const valoresPorDia = Object.values(minutosPorDia)
  const picoMinutosDia = valoresPorDia.length > 0 ? Math.max(...valoresPorDia) : 0
  const duracaoMedia = qtdDuracoes > 0 ? somaDuracoes / qtdDuracoes : 0

  return duracaoMedia > 0 ? Math.round(picoMinutosDia / duracaoMedia) : 0
}

const consultaPorMedico = medicosPermitidos.map((medico) => {
  const med = normalize(medico)
  const medKey = medicoKey(medico)

  const RETORNOS = [
  'RETORNO',
  'RETORNO - COMBO LIPEDEMA',
  'RETORNO - CRIOESCLEROTERAPIA',
  'RETORNO - DOPPLER (COMBO)',
  'RETORNO - ESCLEROTERAPIA AMPLIADA',
  'RETORNO - ESCLEROTERAPIA COM ESPUMA',
  'RETORNO - ESCLEROTERAPIA CONVENCIONAL',
  'RETORNO DE LASER TRANSDERMICO',
  'RETORNO DE LASER TRANSDERMICO - NITROSO',
  'RETORNO LASER TRANSDERMICO - COM NITROSO',
  'RETORNO- LASER TRANSDERMICO',
]

  const atendimentosAgendaMedico = noShowFiltrado.filter((item: any) => {
    const profissional = normalize(item['Profissional'])


    return profissional.includes(med.split(' ')[1] || med)
  })


const canceladosMedico = atendimentosAgendaMedico.filter((item: any) => {
  const status = normalize(item['Status'])

  return status.includes('CANCELADO')
}).length

const reagendadosMedico = atendimentosAgendaMedico.filter((item: any) => {
  const status = normalize(item['Status'])

  return status.includes('REAGENDADO')
}).length

  const atendimentosFinalizadosMedico = atendimentosAgendaMedico.filter((item: any) =>
    normalize(item['Status']).includes('FINALIZADO')
  )

  const atendimentosMedico = atendimentosFinalizadosMedico.length

  // Tempo médio de espera e de atendimento (em minutos), só dos
  // atendimentos finalizados no período — vem de kommo.amplimed
  // ("Tempo espera(min)" / "Tempo atend(min)").
  const temposEspera = atendimentosFinalizadosMedico
    .map((item: any) => toNumber(item['Tempo espera(min)']))
    .filter((min: number) => min > 0)

  const temposAtendimento = atendimentosFinalizadosMedico
    .map((item: any) => toNumber(item['Tempo atend(min)']))
    .filter((min: number) => min > 0)

  const tempoEsperaMedio =
    temposEspera.length > 0
      ? Math.round(
          temposEspera.reduce((acc: number, min: number) => acc + min, 0) /
            temposEspera.length
        )
      : 0

  const tempoAtendimentoMedio =
    temposAtendimento.length > 0
      ? Math.round(
          temposAtendimento.reduce((acc: number, min: number) => acc + min, 0) /
            temposAtendimento.length
        )
      : 0

  const manha = atendimentosFinalizadosMedico.filter((item: any) => {
    const data = parseDataAmplimed(item['Data e hora Agendada'])
    if (!data) return false

    const minutos = data.getHours() * 60 + data.getMinutes()
    return minutos <= 720
  }).length

  const tarde = atendimentosFinalizadosMedico.filter((item: any) => {
    const data = parseDataAmplimed(item['Data e hora Agendada'])
    if (!data) return false

    const minutos = data.getHours() * 60 + data.getMinutes()
    return minutos >= 721 && minutos <= 1200
  }).length

  const retornos = atendimentosAgendaMedico.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])

  if (!status.includes('FINALIZADO')) return false
  if (!procedimento) return false

  return RETORNOS.some((retorno) =>
    procedimento.includes(normalize(retorno))
  )
}).length


  const consultasProcedimentos = [
  'COMBO LIPEDEMA',
  'COMBO VASCULAR',
  'COMBO VASCULAR CLINICA',
  'CONSULTA',
  'CONSULTA - LIPEDEMA',
  'CONSULTA - VASCULAR',
  'CONSULTA DE 1ª VEZ',
  'CONSULTA EM CONSULTÓRIO',
]

const consultasPrimeiraVezLista = atendimentosAgendaMedico.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])

  if (!status.includes('FINALIZADO')) return false
  if (!procedimento) return false

  return consultasProcedimentos.some((consulta) =>
    procedimento.includes(normalize(consulta))
  )
})

const consultasPrimeiraVez = consultasPrimeiraVezLista.length

const cirurgiasProcedimentos = [
  'CIRURGIA VARIZES - TRATAMENTO CIRÚRGICO DE DOIS MEMBROS',
  'CIRURGIA VARIZES - TRATAMENTO CIRÚRGICO ENDOLASER',
  'CIRURGIA VARIZES - TRATAMENTO CIRÚRGICO DE UM MEMBRO',
  'MICROCIRURGIA COM NITROSO',
]


const produtosBreno = propostasFechadasLeads.filter((item: any) => {
  const produtos = String(item.Produto || '')
    .split(',')
    .map((p) => normalize(p))

  const possuiProdutoValido = produtos.some((produto) =>
    produto.includes('INJETAVEL') ||
    produto.includes('INJETAVEL CUSTO') ||
    produto.includes('PROTOCOLO RESET METABOLICO MASTER') ||
    produto.includes('PERNAS PLENAS') ||
    produto.includes('RESET METABOLICO BRENO') ||
    produto.includes('EMAGRECIMENTO PLENO') ||
    produto.includes('IMPLANTE') ||
    produto.includes('EMAGRECIMENTO PLENO START') ||
produto.includes('EMAGRECIMENTO PLENO ACELERADOR') ||
produto.includes('EMAGRECIMENTO PLENO SUPREMO') ||
produto.includes('PERNAS PLENAS START') ||
produto.includes('PERNAS PLENAS ACELERADOR') ||
produto.includes('PERNAS PLENAS SUPREMO') ||
produto.includes('PLENO TOTAL 3 MESES') ||
produto.includes('PLENO TOTAL 6 MESES') ||
produto.includes('HERA') ||
    produto.includes('SUBCISION COM BIOESTIMULADOR')
  )

  return (
    med.includes('BRENO') &&
    medicoKey(item.medico) === medicoKey(medico) &&
    statusIs(item, 'VENDA GANHA') &&
    inRange(parseDateLocal(item.closed_at), range.start, range.end) &&
    possuiProdutoValido
  )
})


let qtdInjetaveisVendidos = 0
let valorInjetaveisVendidos = 0

let qtdProtocolosVendidos = 0
let valorProtocolosVendidos = 0

produtosBreno.forEach((item: any) => {
  const produtos = Array.isArray(item.Produto)
    ? item.Produto
    : String(item.Produto || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)

  if (!produtos.length) return

  const venda = toNumber(item.venda)
  const valorPorProduto = venda / produtos.length

  produtos.forEach((p: string) => {
    const produto = normalize(p)

    const ehInjetavel =
      produto.includes('INJETAVEL') ||
      produto.includes('INJETAVEL CUSTO')

    const ehProtocolo =
      produto.includes('PROTOCOLO RESET METABOLICO MASTER') ||
      produto.includes('PERNAS PLENAS') ||
      produto.includes('IMPLANTE') ||
      produto.includes('RESET METABOLICO') ||
produto.includes('EMAGRECIMENTO PLENO START') ||
produto.includes('EMAGRECIMENTO PLENO ACELERADOR') ||
produto.includes('EMAGRECIMENTO PLENO SUPREMO') ||
produto.includes('PERNAS PLENAS START') ||
produto.includes('PERNAS PLENAS ACELERADOR') ||
produto.includes('PERNAS PLENAS SUPREMO') ||
produto.includes('PLENO TOTAL 3 MESES') ||
produto.includes('HERA') ||
produto.includes('PLENO TOTAL 6 MESES') ||
      produto.includes('EMAGRECIMENTO PLENO')

    if (ehInjetavel) {
      qtdInjetaveisVendidos += 1
      valorInjetaveisVendidos += valorPorProduto
    }

    if (ehProtocolo) {
      qtdProtocolosVendidos += 1
      valorProtocolosVendidos += valorPorProduto
    }
  })
})

if (med.includes('BRENO')) {
  console.log('INJETAVEIS', {
    qtd: qtdInjetaveisVendidos,
    valor: valorInjetaveisVendidos,
  })

  console.log('PROTOCOLOS', {
    qtd: qtdProtocolosVendidos,
    valor: valorProtocolosVendidos,
  })
}

const procedimentosMedicoLista = atendimentosAgendaMedico.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])


  if (!status.includes('FINALIZADO')) return false
  if (!procedimento) return false

  const ehConsulta = consultasProcedimentos.some((consulta) =>
    procedimento.includes(normalize(consulta))
  )

  const ehCirurgia = cirurgiasProcedimentos.some((cirurgia) =>
    procedimento.includes(normalize(cirurgia))
  )

  const ehRetorno = RETORNOS.some((retorno) =>
    procedimento.includes(normalize(retorno))
  )

  return !ehConsulta && !ehCirurgia && !ehRetorno
})

const procedimentosMedico = procedimentosMedicoLista.length

const cirurgiasMedicoLista = atendimentosAgendaMedico.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])

  const statusValido =
    status.includes('FINALIZADO') ||
    status.includes('CONFIRMADO')

  if (!statusValido) return false
  if (!procedimento) return false

  return cirurgiasProcedimentos.some((cirurgia) =>
    procedimento.includes(normalize(cirurgia))
  )
})

const cirurgiasMedico = cirurgiasMedicoLista.length

  const noShowMedico = atendimentosAgendaMedico.filter((item: any) => {
    const status = normalize(item['Status'])

    return (
      status.includes('NAO COMPARECEU') ||
      status.includes('NCOMPARECEU') ||
      status.includes('N COMPARECEU')
    )
  }).length

  const vendasConsultaMedico = consultaGanhosLeads.filter(
    (lead) => medicoKey(lead.medico) === medicoKey(medico)
  )

  const quantidadeConsulta = vendasConsultaMedico.length

  const valorConsulta = vendasConsultaMedico.reduce(
    (acc, lead) => acc + toNumber(lead.faturamento),
    0
  )

  const ticketMedio =
    quantidadeConsulta > 0 ? valorConsulta / quantidadeConsulta : 0

  const evolucaoConsulta = evolucaoDiaria.map((dia) => {
  const diaData = parseLocalDate(dia.data)

  return vendasConsultaMedico.filter((lead) => {
    const data = parseDateLocal(lead.closed_at)

    return data && data >= startOfDay(diaData) && data <= endOfDay(diaData)
  }).length
})

const evolucaoProcedimentos = evolucaoDiaria.map((dia) => {
  const diaData = parseLocalDate(dia.data)

  return procedimentosMedicoLista.filter((item: any) => {
    const data = parseDataAmplimed(item['Data e hora Agendada'])

    return data && data >= startOfDay(diaData) && data <= endOfDay(diaData)
  }).length
})

const evolucaoConsultaPrimeiraVez = evolucaoDiaria.map((dia) => {
  const diaData = parseLocalDate(dia.data)

  return consultasPrimeiraVezLista.filter((item: any) => {
    const data = parseDataAmplimed(item['Data e hora Agendada'])

    return data && data >= startOfDay(diaData) && data <= endOfDay(diaData)
  }).length
})

const evolucaoCirurgias = evolucaoDiaria.map((dia) => {
  const diaData = parseLocalDate(dia.data)

  return cirurgiasMedicoLista.filter((item: any) => {
    const data = parseDataAmplimed(item['Data e hora Agendada'])

    return data && data >= startOfDay(diaData) && data <= endOfDay(diaData)
  }).length
})
  
if (med.includes('BRENO')) {
  console.log('BRENO produtosBreno:', produtosBreno.map((x:any) => ({
    produto: x.Produto,
    venda: x.venda,
    status: x.status_id,
    closed_at: x.closed_at,
    medico: x.medico,
  })))
}

// Período anterior (comparativo "vs anterior") — mesma classificação usada acima
// para o período atual, aplicada aos datasets já filtrados para o período anterior
// (noShowFiltradoAnterior / consultaGanhosAnterior / procedimentosGanhosAnterior).
const atendimentosAgendaMedicoAnterior = noShowFiltradoAnterior.filter((item: any) => {
  const profissional = normalize(item['Profissional'])
  return profissional.includes(med.split(' ')[1] || med)
})

const canceladosMedicoAnterior = atendimentosAgendaMedicoAnterior.filter((item: any) =>
  normalize(item['Status']).includes('CANCELADO')
).length

const reagendadosMedicoAnterior = atendimentosAgendaMedicoAnterior.filter((item: any) =>
  normalize(item['Status']).includes('REAGENDADO')
).length

const atendimentosMedicoAnterior = atendimentosAgendaMedicoAnterior.filter((item: any) =>
  normalize(item['Status']).includes('FINALIZADO')
).length

const retornosAnterior = atendimentosAgendaMedicoAnterior.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])

  if (!status.includes('FINALIZADO')) return false
  if (!procedimento) return false

  return RETORNOS.some((retorno) => procedimento.includes(normalize(retorno)))
}).length

const consultasPrimeiraVezAnterior = atendimentosAgendaMedicoAnterior.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])

  if (!status.includes('FINALIZADO')) return false
  if (!procedimento) return false

  return consultasProcedimentos.some((consulta) => procedimento.includes(normalize(consulta)))
}).length

const procedimentosMedicoAnterior = atendimentosAgendaMedicoAnterior.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])

  if (!status.includes('FINALIZADO')) return false
  if (!procedimento) return false

  const ehConsulta = consultasProcedimentos.some((consulta) => procedimento.includes(normalize(consulta)))
  const ehCirurgia = cirurgiasProcedimentos.some((cirurgia) => procedimento.includes(normalize(cirurgia)))
  const ehRetorno = RETORNOS.some((retorno) => procedimento.includes(normalize(retorno)))

  return !ehConsulta && !ehCirurgia && !ehRetorno
}).length

const cirurgiasMedicoAnterior = atendimentosAgendaMedicoAnterior.filter((item: any) => {
  const status = normalize(item['Status'])
  const procedimento = normalize(item['Procedimento'])

  const statusValido = status.includes('FINALIZADO') || status.includes('CONFIRMADO')

  if (!statusValido) return false
  if (!procedimento) return false

  return cirurgiasProcedimentos.some((cirurgia) => procedimento.includes(normalize(cirurgia)))
}).length

const noShowMedicoAnterior = atendimentosAgendaMedicoAnterior.filter((item: any) => {
  const status = normalize(item['Status'])

  return (
    status.includes('NAO COMPARECEU') ||
    status.includes('NCOMPARECEU') ||
    status.includes('N COMPARECEU')
  )
}).length

const vendasConsultaMedicoAnterior = consultaGanhosAnterior.filter(
  (lead) => medicoKey(lead.medico) === medicoKey(medico)
)

const quantidadeConsultaAnterior = vendasConsultaMedicoAnterior.length

const valorConsultaAnterior = vendasConsultaMedicoAnterior.reduce(
  (acc, lead) => acc + toNumber(lead.faturamento),
  0
)

const ticketMedioAnterior =
  quantidadeConsultaAnterior > 0 ? valorConsultaAnterior / quantidadeConsultaAnterior : 0

const vendasMedicoAnterior = procedimentosGanhosAnterior.filter(
  (lead: any) => medicoKey(lead.medico) === medicoKey(medico)
)

const valorVendasAnterior = vendasMedicoAnterior.reduce(
  (acc: number, lead: any) => acc + toNumber(lead.venda),
  0
)

const produtosBrenoAnterior = procedimentosGanhosAnterior.filter((item: any) => {
  const produtos = String(item.Produto || '')
    .split(',')
    .map((p) => normalize(p))

  const possuiProdutoValido = produtos.some((produto) =>
    produto.includes('INJETAVEL') ||
    produto.includes('INJETAVEL CUSTO') ||
    produto.includes('PROTOCOLO RESET METABOLICO MASTER') ||
    produto.includes('PERNAS PLENAS') ||
    produto.includes('RESET METABOLICO BRENO') ||
    produto.includes('EMAGRECIMENTO PLENO') ||
    produto.includes('IMPLANTE') ||
    produto.includes('EMAGRECIMENTO PLENO START') ||
produto.includes('EMAGRECIMENTO PLENO ACELERADOR') ||
produto.includes('EMAGRECIMENTO PLENO SUPREMO') ||
produto.includes('PERNAS PLENAS START') ||
produto.includes('PERNAS PLENAS ACELERADOR') ||
produto.includes('PERNAS PLENAS SUPREMO') ||
produto.includes('PLENO TOTAL 3 MESES') ||
produto.includes('PLENO TOTAL 6 MESES') ||
produto.includes('HERA') ||
    produto.includes('SUBCISION COM BIOESTIMULADOR')
  )

  return (
    med.includes('BRENO') &&
    medicoKey(item.medico) === medicoKey(medico) &&
    statusIs(item, 'VENDA GANHA') &&
    possuiProdutoValido
  )
})

let qtdInjetaveisVendidosAnterior = 0
let valorInjetaveisVendidosAnterior = 0

let qtdProtocolosVendidosAnterior = 0
let valorProtocolosVendidosAnterior = 0

produtosBrenoAnterior.forEach((item: any) => {
  const produtos = Array.isArray(item.Produto)
    ? item.Produto
    : String(item.Produto || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)

  if (!produtos.length) return

  const venda = toNumber(item.venda)
  const valorPorProduto = venda / produtos.length

  produtos.forEach((p: string) => {
    const produto = normalize(p)

    const ehInjetavel =
      produto.includes('INJETAVEL') ||
      produto.includes('INJETAVEL CUSTO')

    const ehProtocolo =
      produto.includes('PROTOCOLO RESET METABOLICO MASTER') ||
      produto.includes('PERNAS PLENAS') ||
      produto.includes('IMPLANTE') ||
      produto.includes('RESET METABOLICO') ||
produto.includes('EMAGRECIMENTO PLENO START') ||
produto.includes('EMAGRECIMENTO PLENO ACELERADOR') ||
produto.includes('EMAGRECIMENTO PLENO SUPREMO') ||
produto.includes('PERNAS PLENAS START') ||
produto.includes('PERNAS PLENAS ACELERADOR') ||
produto.includes('PERNAS PLENAS SUPREMO') ||
produto.includes('PLENO TOTAL 3 MESES') ||
produto.includes('HERA') ||
produto.includes('PLENO TOTAL 6 MESES') ||
      produto.includes('EMAGRECIMENTO PLENO')

    if (ehInjetavel) {
      qtdInjetaveisVendidosAnterior += 1
      valorInjetaveisVendidosAnterior += valorPorProduto
    }

    if (ehProtocolo) {
      qtdProtocolosVendidosAnterior += 1
      valorProtocolosVendidosAnterior += valorPorProduto
    }
  })
})

  return {
  medico: medKey,

  consultasPrimeiraVez,
  evolucaoConsultaPrimeiraVez,

  atendimentos: atendimentosMedico,
  manha,
  tarde,
  retornos,
  tempoEsperaMedio,
  tempoAtendimentoMedio,
  // Sinaliza quando não existe NENHUM registro de agenda (amplimed) pro
  // médico nesse período — diferente de "teve agenda mas zero
  // comparecimento". Sem isso, um atraso na sincronização do amplimed
  // (ex: dado só vai até 31/08 e o usuário filtra setembro) aparece como
  // "0%" de ocupação, que parece um resultado real em vez de "não dá pra
  // calcular, falta sincronizar".
  agendaSemDados: atendimentosAgendaMedico.length === 0,
  // Ocupação da agenda: dos atendimentos que o médico tem capacidade de
  // fazer no período selecionado (capacidade diária estimada pelo pico
  // histórico × dias úteis do período), quantos ele de fato realizou.
  capacidadeAgenda: (() => {
    const capacidadeDiaria = getCapacidadeDiariaEstimada(med)
    const diasUteisPeriodo = countDiasUteis(range.start, range.end)
    const capacidadePeriodo = capacidadeDiaria * diasUteisPeriodo

    return capacidadePeriodo > 0
      ? Math.min(
          Math.round((atendimentosMedico / capacidadePeriodo) * 100),
          100
        )
      : 0
  })(),
  noShow: noShowMedico,
  noShowPercent:
  atendimentosAgendaMedico.length > 0
    ? Math.round((noShowMedico / atendimentosAgendaMedico.length) * 100)
    : 0,

  procedimentos:
  med.includes('BRENO')
    ? 1
    : procedimentosMedico,
  cirurgias: cirurgiasMedico,

  injetaveisVendidos: qtdInjetaveisVendidos,
valorInjetaveisVendidos,

protocolosVendidos: qtdProtocolosVendidos,
valorProtocolosVendidos,

  cancelados: canceladosMedico,
reagendados: reagendadosMedico,

  quantidadeConsulta,
  valorConsulta,
  ticketMedio,
  evolucaoConsulta,
  proximosAtendimentos: 0,

  atendimentosAnterior: atendimentosMedicoAnterior,
  retornosAnterior,
  noShowAnterior: noShowMedicoAnterior,
  canceladosAnterior: canceladosMedicoAnterior,
  reagendadosAnterior: reagendadosMedicoAnterior,
  consultasPrimeiraVezAnterior,
  procedimentosAnterior:
    med.includes('BRENO')
      ? 1
      : procedimentosMedicoAnterior,
  cirurgiasAnterior: cirurgiasMedicoAnterior,
  injetaveisVendidosAnterior: qtdInjetaveisVendidosAnterior,
  valorInjetaveisVendidosAnterior,
  protocolosVendidosAnterior: qtdProtocolosVendidosAnterior,
  valorProtocolosVendidosAnterior,
  quantidadeConsultaAnterior,
  valorConsultaAnterior,
  ticketMedioAnterior,
  valorVendasAnterior,
  faturamentoConsolidadoAnterior: valorConsultaAnterior + valorVendasAnterior,
  evolucaoProcedimentos:
  med.includes('BRENO')
    ? evolucaoProcedimentos.map((v, i) => {
        const dia = evolucaoDiaria[i]
        const diaData = parseLocalDate(dia.data)

        const subcisionDia = produtosBreno.filter((item: any) => {
          const produto = normalize(item['Produto'])
          const data = parseDateLocal(item.closed_at)

          return (
            produto.includes('SUBCISION COM BIOESTIMULADOR') &&
            data &&
            data >= startOfDay(diaData) &&
            data <= endOfDay(diaData)
          )
        }).length

        return v + subcisionDia
      })
    : evolucaoProcedimentos,
  evolucaoCirurgias,
    
}
})

const atendimentoConsulta = Object.values(
  consultaGanhosLeads.reduce((acc: any, lead: any) => {
    const tipo = String(lead.Atendimento || '').trim().toUpperCase()

    if (!tipo || tipo === 'NULL') return acc

    acc[tipo] = acc[tipo] || {
      nome: tipo,
      qtd: 0,
      valor: 0,
    }

    acc[tipo].qtd += 1
    acc[tipo].valor += toNumber(lead.faturamento || lead.venda || 0)

    return acc
  }, {})
).sort((a: any, b: any) => b.qtd - a.qtd)

const conveniosConsulta = Object.values(
  consultaGanhosLeads.reduce((acc: any, lead: any) => {
    const convenio = String(lead['Convenio'] || '').trim().toUpperCase()

    if (!convenio || convenio === 'NULL') return acc

    acc[convenio] = acc[convenio] || {
      nome: convenio,
      qtd: 0,
      valor: 0,
    }

    acc[convenio].qtd += 1
    acc[convenio].valor += toNumber(lead.faturamento || lead.venda || 0)

    return acc
  }, {})
).sort((a: any, b: any) => b.qtd - a.qtd)

const totalReagendados = consultaPorMedico.reduce(
  (acc, medico) => acc + Number(medico.reagendados || 0),
  0
)

const totalCancelados = consultaPorMedico.reduce(
  (acc, medico) => acc + Number(medico.cancelados || 0),
  0
)

const totalReagendadosAnterior = medicosPermitidos.reduce((acc, medico) => {
  const med = normalize(medico)

  const atendimentosAgendaMedicoAnterior = noShowFiltradoAnterior.filter((item: any) => {
    const profissional = normalize(item['Profissional'])
    return profissional.includes(med.split(' ')[1] || med)
  })

  return (
    acc +
    atendimentosAgendaMedicoAnterior.filter((item: any) =>
      normalize(item['Status']).includes('REAGENDADO')
    ).length
  )
}, 0)

const totalCanceladosAnterior = medicosPermitidos.reduce((acc, medico) => {
  const med = normalize(medico)

  const atendimentosAgendaMedicoAnterior = noShowFiltradoAnterior.filter((item: any) => {
    const profissional = normalize(item['Profissional'])
    return profissional.includes(med.split(' ')[1] || med)
  })

  return (
    acc +
    atendimentosAgendaMedicoAnterior.filter((item: any) =>
      normalize(item['Status']).includes('CANCELADO')
    ).length
  )
}, 0)

const totalAgendamentosExperiencia =
  totalAtendimentos + totalReagendados + totalCancelados

const reagendadosPercent = safePercent(
  totalReagendados,
  totalAgendamentosExperiencia
)

const canceladosPercent = safePercent(
  totalCancelados,
  totalAgendamentosExperiencia
)
console.log({
  consultaPorMedico,
  evolucaoDiaria,
  consultaGanhosLeads: consultaGanhosLeads.length,
  leadsAgendados: leadsAgendados.length,
  atendimentoConsulta,
  totalFinalizados,
  totalNoShow,
  totalReagendados,
  totalCancelados,
})

const painelAtendimento = {
  totalPrimeiraVez: consultaPorMedico.reduce(
    (acc, medico) => acc + Number(medico.consultasPrimeiraVez || 0),
    0
  ),

  totalRecebimentoConsulta: consultaPorMedico.reduce(
    (acc, medico) => acc + Number(medico.quantidadeConsulta || 0),
    0
  ),

  faturamentoConsulta: consultaPorMedico.reduce(
    (acc, medico) => acc + Number(medico.valorConsulta || 0),
    0
  ),

  ticketMedioConsulta:
    consultaPorMedico.reduce(
      (acc, medico) => acc + Number(medico.quantidadeConsulta || 0),
      0
    ) > 0
      ? consultaPorMedico.reduce(
          (acc, medico) => acc + Number(medico.valorConsulta || 0),
          0
        ) /
        consultaPorMedico.reduce(
          (acc, medico) => acc + Number(medico.quantidadeConsulta || 0),
          0
        )
      : 0,

  atendimentoPorDia: evolucaoDiaria.map((dia, index) => ({
    data: dia.data,
    label: dia.label,
    quantidade: consultaPorMedico.reduce(
      (acc, medico) =>
        acc + Number(medico.evolucaoConsultaPrimeiraVez?.[index] || 0),
      0
    ),
  })),
  totalAgendamentos: leadsAgendados.length,
  statusAgenda: {
    finalizados: totalFinalizados,
    noShow: totalNoShow,
    reagendados: totalReagendados,
    cancelados: totalCancelados,
  },

  evolucaoFaturamento: evolucaoDiaria.map((dia) => {
    const diaData = parseLocalDate(dia.data)

    const valorConsulta = consultaGanhosLeads
      .filter((lead) => {
        const data = parseDateLocal(lead.closed_at)
        return data && data >= startOfDay(diaData) && data <= endOfDay(diaData)
      })
      .reduce((acc, lead) => acc + toNumber(lead.faturamento), 0)

    // Reabord (reabordagem fechada) soma no mesmo faturamento do dia, igual
    // ao critério de valorTotalReabord (status FECHADO (GANHO)).
    const valorReabord = reabordLeads
      .filter((lead) => {
        if (!statusIs(lead, 'FECHADO (GANHO)')) return false
        const data = parseDateLocal(lead.closed_at)
        return data && data >= startOfDay(diaData) && data <= endOfDay(diaData)
      })
      .reduce((acc, lead) => acc + toNumber(lead.faturamento), 0)

    return {
      data: dia.data,
      label: dia.label,
      valor: valorConsulta + valorReabord,
    }
  }),

  agendamentosPorOrigem: buildOrigens(leadsAgendados, origemModo, true),

  finalizadosParticularConvenio: atendimentoConsulta,
}


    const payload = {
      ok: true,
      filtros: {
        periodo,
        segmento,
        inicio: range.start.toISOString(),
        fim: range.end.toISOString(),
      },

      kpis: {
      marketing: {
      totalEntradas,
      naoQualificados,
      naoQualificadosPercent: safePercent(naoQualificados, totalEntradas),
      leadsAceitos,
      leadsAceitosPercent: safePercent(leadsAceitos, totalEntradas),
      convertidos,
      convertidosPercent: safePercent(convertidos, leadsAceitos),
      leadA,
      leadB,
      leadC,
      leadD,
      convertidoLeadA,
      convertidoLeadB,
      convertidoLeadC,
      convertidoLeadD,
       },
      comercialConsulta: {
      quantidadeConsulta,
      valorTotalConsulta,
      ticketMedioConsulta,
      ritmoConsulta,
      diasUteisRitmoPeriodo,
      quantidadeReabord,
      valorTotalReabord,
      ticketMedioReabord,
      quantidadeTotal:
      quantidadeConsulta + quantidadeReabord,
      valorTotal:
      valorTotalConsulta + valorTotalReabord,
      ticketMedioTotal:
      quantidadeConsulta + quantidadeReabord > 0
      ? (
          valorTotalConsulta +
          valorTotalReabord
        ) /
        (
          quantidadeConsulta +
          quantidadeReabord
        )
      : 0,
},
        comercialVendas: {
  propostasEnviadas,
  propostasFechadas,
  propostasFechadasPercent,
  valorTotalVendas,
  ticketMedioVendas,
  ritmoVendas,
  leadsParadosVendas,
  cicloVendaDias,
  metaPropostasFechadasPercent: 70,
  metaValorTotalVendas,
  metaTicketMedio: META_TICKET_MEDIO,
},
  experienciaCliente: {
  noShow: totalNoShow,
  noShowPercent,
  metaNoShowPercent,
  metaNoShowQuantidade,

  reagendados: totalReagendados,
  reagendadosPercent,

  cancelados: totalCancelados,
  canceladosPercent,

  npsGoogle,
  npsGooglePercent,
  metaNpsGoogle,
},
      },
        campanhaSiteRodolpho: {
          total: leadsSiteRodolpho.length,
          porStatus: statusSiteRodolpho,
        },
        tarefasProximaSemana: {
  consulta: tarefasProximaSemanaConsulta,
  vendas: tarefasProximaSemanaVendas,
  total: tarefasProximaSemanaConsulta + tarefasProximaSemanaVendas,
},
consultaPorMedico,
painelAtendimento,
      consolidado: {
        qtdVendas: consolidadoQtdVendas,
        valorVendas: consolidadoValorVendas,
        ticketMedio: consolidadoTicketMedio,
        metaValorVendas: metaValorTotalVendas,
        metaTicketMedio: metaTicketMedioConsolidado,

      },
      campanhaMeta,
      comparativo: {
      atendimento: {
      totalPrimeiraVezAnterior,
  },
  marketing: {
    totalEntradasAnterior,
    naoQualificadosAnterior,
    leadsAceitosAnterior,
    leadAAnterior,
    leadBAnterior,
    leadCAnterior,
    leadDAnterior,
    convertidosAnterior,
  },

  comercialConsulta: {
    quantidadeConsultaAnterior: quantidadeAnterior,
    valorTotalConsultaAnterior: valorAnterior,
    ticketMedioConsultaAnterior: ticketAnterior,

    quantidadeReabordAnterior: quantidadeAnteriorReabord,
    valorTotalReabordAnterior: valorAnteriorReabord,
    ticketMedioReabordAnterior: ticketAnteriorReabord,

    quantidadeTotalAnterior:
      quantidadeAnterior + quantidadeAnteriorReabord,

    valorTotalAnterior:
      valorAnterior + valorAnteriorReabord,

    ticketMedioTotalAnterior:
      quantidadeAnterior + quantidadeAnteriorReabord > 0
        ? (valorAnterior + valorAnteriorReabord) /
          (quantidadeAnterior + quantidadeAnteriorReabord)
        : 0,
  },

  comercialVendas: {
    propostasEnviadasAnterior,
    propostasFechadasAnterior: ganhasAnterior,
    propostasPerdidasAnterior: perdidasAnterior,
    propostasFechadasPercentAnterior: conversaoAnterior,
    valorTotalVendasAnterior: valorAnteriorVendas,
    ticketMedioVendasAnterior: ticketAnteriorVendas,
  },

  experienciaCliente: null,

  consolidado: {
    qtdVendasAnterior: quantidadeAnteriorConsolidado,
    valorVendasAnterior: valorAnteriorConsolidado,
    ticketMedioAnterior: ticketAnteriorConsolidado,
  },

  statusAgenda: {
    finalizadosAnterior: totalFinalizadosAnterior,
    noShowAnterior: totalNoShowAnterior,
    reagendadosAnterior: totalReagendadosAnterior,
    canceladosAnterior: totalCanceladosAnterior,
  },
},

      funil,
      funilVendas,
      produtosVendidos,
      campanhasVendidas,
      campanhasConsulta,
      vendasPorMedico,
      funilReabord,
      evolucaoDiaria,
      origens,
      atendimentoConsulta,
      conveniosConsulta,

      primeiraMensagem: {
        total: leadsPrimeiraMensagem.length,
        origens: origensPrimeiraMensagem,
      },

      origensPorEtapa: {
      entrada: buildOrigens(leadsEntrada, origemModo),
      naoQualificado: buildOrigens(leadsNaoQualificados, origemModo),
      qualificado: buildOrigens(leadsQualificados, origemModo),
      agendado: buildOrigens(leadsAgendados, origemModo),
},

origensQualificadosPorTag,
origensVendaConsulta: campanhasConsulta,
origensPropostasFechadas: campanhasVendidas,

reabordLeads,
    }

    setCachedResponse(cacheKey, payload)

    return Response.json(payload)
  } catch (err: any) {
    return Response.json({
      ok: false,
      error: err.message || 'Erro inesperado',
    })
  }
}