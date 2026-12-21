import { chaveData, diasDoMes } from './dias-uteis'

const SUPABASE_URL = 'https://afxgfgvdmgxcvamginjc.supabase.co'

export function toNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return 0
  if (typeof value === 'number') return value

  const raw = String(value).trim()
  if (!raw) return 0

  const normalized = raw.replace(/\s/g, '').replace(/\./g, '').replace(',', '.')
  const parsed = Number(normalized)

  return Number.isFinite(parsed) ? parsed : 0
}

function supabaseHeaders() {
  return {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
    Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}`,
    'Accept-Profile': 'kommo',
  }
}

type LeadResumo = { venda?: number | string | null; faturamento?: number | string | null }

async function buscarLeadsFechados(pipelineId: string, status: string, inicio: string, fim: string): Promise<LeadResumo[]> {
  const url =
    `${SUPABASE_URL}/rest/v1/leads?pipeline_id=eq.${pipelineId}&status_id=eq.${encodeURIComponent(status)}` +
    `&closed_at=gte.${inicio}&closed_at=lt.${fim}&is_deleted=is.false&select=venda,faturamento`

  const response = await fetch(url, { headers: supabaseHeaders() })
  if (!response.ok) throw new Error(await response.text())

  return response.json()
}

// Mesmo critério do consolidadoValorVendas em src/app/api/test/route.ts: soma
// faturamento de Consulta (GANHOU) + Reabord (FECHADO (GANHO)) + venda de
// Vendas (VENDA GANHA, venda > 0).
export async function calcularFaturamento(inicio: string, fim: string) {
  const [consulta, reabord, vendas] = await Promise.all([
    buscarLeadsFechados('CONSULTA', 'GANHOU', inicio, fim),
    buscarLeadsFechados('REABORD', 'FECHADO (GANHO)', inicio, fim),
    buscarLeadsFechados('VENDAS', 'Venda ganha', inicio, fim),
  ])

  const vendasValidas = vendas.filter((l) => toNumber(l.venda) > 0)
  const valorConsulta = consulta.reduce((acc, l) => acc + toNumber(l.faturamento), 0)
  const valorReabord = reabord.reduce((acc, l) => acc + toNumber(l.faturamento), 0)
  const valorVendas = vendasValidas.reduce((acc, l) => acc + toNumber(l.venda), 0)

  return valorConsulta + valorReabord + valorVendas
}

// Meta mensal "cheia" de cada mês (dezembro/2026 é a exceção, ver metaDoMes).
export function getMetaMensal(ano: number, mes: number) {
  if (ano === 2026 && mes === 10) return 1000000 // novembro
  if (ano === 2026 && mes === 11) return 500000 // dezembro

  if (ano > 2026 || (ano === 2026 && mes >= 8)) return 1000000

  return 750000
}

// Campanha "Novembro + Dezembro" (reunião de 06/11 e ajuste de 12/11/2026):
// novembro tem meta própria de R$1.000.000. Dezembro começa com R$500.000 e,
// quando novembro fecha, o que faltou (ou passou) da meta de R$1.000.000 soma
// (ou desconta) nela, nunca abaixo de zero. Até 18/12 (último dia trabalhado da
// campanha) a meta do dia é dividida pelos dias úteis até lá; depois disso a
// meta de dezembro continua valendo, dividida pelos dias úteis até o fim do mês.
const INICIO_NOVEMBRO = new Date(2026, 10, 1) // 01/11/2026
const INICIO_DEZEMBRO = new Date(2026, 11, 1) // 01/12/2026
const FIM_CAMPANHA = new Date(2026, 11, 18) // 18/12/2026
const META_NOVEMBRO = 1000000
const META_DEZEMBRO_BASE = 500000

function diasUteisNoIntervalo(hoje: Date, fim: Date) {
  const hojeChave = chaveData(hoje)
  const fimChave = chaveData(fim)
  const dias = diasDoMes(hoje).filter((d) => chaveData(d.data) <= fimChave)

  return {
    restantes: dias.filter((d) => d.util && chaveData(d.data) >= hojeChave).length,
    passados: dias.filter((d) => d.util && chaveData(d.data) < hojeChave).length,
  }
}

// Faturado do período dividido em "até ontem" e "hoje" — a meta do dia precisa
// ser a mesma o dia inteiro (base = o que faltava ao abrir o dia). Se ela fosse
// calculada já descontando as vendas de hoje, encolheria a cada venda e o
// "meta do dia batida" apareceria antes da hora.
async function faturamentoDoPeriodo(inicioPeriodo: Date, hoje: Date) {
  const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1)

  const [realizadoAteOntem, realizadoHoje] = await Promise.all([
    calcularFaturamento(inicioPeriodo.toISOString(), inicioHoje.toISOString()),
    calcularFaturamento(inicioHoje.toISOString(), amanha.toISOString()),
  ])

  return { realizado: realizadoAteOntem + realizadoHoje, realizadoAteOntem }
}

function hojeEhDiaUtil(hoje: Date) {
  const chave = chaveData(hoje)
  return diasDoMes(hoje).some((d) => d.util && chaveData(d.data) === chave)
}

// Meta do dia = o que faltava pra meta do período ao abrir o dia ÷ dias úteis
// que restam, contando hoje. Em dia sem expediente (fim de semana/feriado) hoje
// não entra na conta de dias, então vale o que falta agora.
function metaDiariaDeHoje(
  metaTotal: number,
  realizado: number,
  realizadoAteOntem: number,
  diasUteisRestantes: number,
  hoje: Date
) {
  const base = Math.max(metaTotal - (hojeEhDiaUtil(hoje) ? realizadoAteOntem : realizado), 0)
  return diasUteisRestantes > 0 ? base / diasUteisRestantes : base
}

async function metaDoMes(hoje: Date) {
  const ehDezembro2026 = hoje.getFullYear() === 2026 && hoje.getMonth() === 11
  if (!ehDezembro2026) return getMetaMensal(hoje.getFullYear(), hoje.getMonth())

  // Novembro já fechou: o resultado final dele ajusta a meta de dezembro.
  const realizadoNovembro = await calcularFaturamento(INICIO_NOVEMBRO.toISOString(), INICIO_DEZEMBRO.toISOString())
  return Math.max(META_DEZEMBRO_BASE + (META_NOVEMBRO - realizadoNovembro), 0)
}

export async function calcularMetaDinamica(hoje: Date) {
  const inicioPeriodo = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  const fimMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0)
  // Compara só a data: com a hora junto, o próprio 18/12 ficava de fora.
  const antesDoFimDaCampanha = hoje >= INICIO_DEZEMBRO && chaveData(hoje) <= chaveData(FIM_CAMPANHA)
  const fimPeriodo = antesDoFimDaCampanha ? FIM_CAMPANHA : fimMes

  const [totalMeta, { realizado, realizadoAteOntem }] = await Promise.all([
    metaDoMes(hoje),
    faturamentoDoPeriodo(inicioPeriodo, hoje),
  ])
  const { restantes: diasUteisRestantes, passados: diasUteisPassados } = diasUteisNoIntervalo(hoje, fimPeriodo)

  return {
    metaDiaria: metaDiariaDeHoje(totalMeta, realizado, realizadoAteOntem, diasUteisRestantes, hoje),
    realizado,
    falta: Math.max(totalMeta - realizado, 0),
    diasUteisRestantes,
    diasUteisPassados,
    totalMeta,
    fimPeriodo,
    inicioPeriodo,
  }
}
