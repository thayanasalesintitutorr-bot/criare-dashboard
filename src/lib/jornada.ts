// Jornada do paciente: lê o texto do campo "Descritivo" do Kommo (consultas,
// sessões e retornos numerados, com data e status), diz a situação de cada
// paciente e monta a prévia do pós-operatório a partir da agenda da Amplimed.

import { chaveData, feriadosDoAno } from './dias-uteis'

export type StatusItem =
  | 'finalizada'
  | 'agendada'
  | 'faltou'
  | 'cancelada'
  | 'a_agendar'
  | 'outro'

export type ItemJornada = {
  numero: number
  data: string | null // AAAA-MM-DD
  status: StatusItem
  texto: string
}

export type SecaoJornada = { titulo: string; itens: ItemJornada[] }

export type Situacao =
  | 'atrasado'
  | 'falta_agendar'
  | 'em_dia'
  | 'concluida'
  | 'sem_jornada'
  | 'cancelada'

export type ResumoJornada = {
  situacao: Situacao
  total: number
  feitos: number
  pendentes: number // canceladas, faltas e "a agendar"
  vencidos: number // data passada sem baixa, ou falta
  proxima: { data: string; secao: string; aviso: string | null } | null
  ultima: string | null
}

function normalizar(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function statusDe(texto: string): StatusItem {
  const t = normalizar(texto)
  if (/a agendar/.test(t)) return 'a_agendar'
  if (/nao compareceu|ncompareceu|falt/.test(t)) return 'faltou'
  if (/cancel|reagend|remarc/.test(t)) return 'cancelada'
  if (/finaliz|realizad|conclu|feit/.test(t)) return 'finalizada'
  if (/agendad|confirmad|marcad/.test(t)) return 'agendada'
  return 'outro'
}

// Aceita "01: ..." e também "Dose 01: ...", "Protocolo 01: ..."
const REGEX_ITEM = /^\s*(?:(?:dose|protocolo|consulta|sess[aã]o)\s*)?(\d{1,2})\s*[:.)-]\s*(.+)$/i
// A equipe escreve o ano com 4 ou com 2 dígitos (21/09/2026 ou 21/09/26)
const REGEX_DATA = /(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/

export function lerJornada(texto: string): SecaoJornada[] {
  const secoes: SecaoJornada[] = []
  let atual: SecaoJornada = { titulo: 'Jornada', itens: [] }

  for (const linha of texto.split(/\r?\n/)) {
    if (!linha.trim()) continue
    const item = linha.match(REGEX_ITEM)

    if (!item) {
      if (atual.itens.length) secoes.push(atual)
      atual = { titulo: linha.trim(), itens: [] }
      continue
    }

    const resto = item[2].trim()
    const d = resto.match(REGEX_DATA)
    const ano = d && (d[3].length === 2 ? `20${d[3]}` : d[3])
    const data = d ? `${ano}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : null
    const semData = d ? resto.replace(d[0], '').replace(/^[\s:—–-]+/, '') : resto

    atual.itens.push({
      numero: Number(item[1]),
      data,
      status: statusDe(semData),
      texto: semData || 'Sem status',
    })
  }

  if (atual.itens.length) secoes.push(atual)
  return secoes
}

export function hojeBrasilia() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

// Aviso quando a data marcada cai em fim de semana ou feriado
export function avisoDaData(iso: string): string | null {
  const [ano, mes, dia] = iso.split('-').map(Number)
  const data = new Date(ano, mes - 1, dia)
  const feriado = feriadosDoAno(ano).find((f) => chaveData(f.data) === iso)
  if (feriado) return feriado.tipo === 'feriado' ? `Feriado: ${feriado.nome}` : `Facultativo: ${feriado.nome}`
  if (data.getDay() === 0) return 'Cai no domingo'
  if (data.getDay() === 6) return 'Cai no sábado'
  return null
}

export function resumirJornada(secoes: SecaoJornada[], hoje: string): ResumoJornada {
  const itens = secoes.flatMap((s) => s.itens.map((i) => ({ ...i, secao: s.titulo })))

  const feitos = itens.filter((i) => i.status === 'finalizada')
  const pendentes = itens.filter(
    (i) => i.status === 'cancelada' || i.status === 'a_agendar' || i.status === 'faltou'
  ).length
  const vencidos = itens.filter(
    (i) => i.status === 'faltou' || (i.status === 'agendada' && i.data !== null && i.data < hoje)
  ).length
  const futuras = itens
    .filter((i) => i.status === 'agendada' && i.data !== null && i.data >= hoje)
    .sort((a, b) => a.data!.localeCompare(b.data!))

  const proxima = futuras[0]
    ? { data: futuras[0].data!, secao: futuras[0].secao, aviso: avisoDaData(futuras[0].data!) }
    : null
  const ultima = feitos.map((i) => i.data).filter(Boolean).sort().pop() ?? null

  let situacao: Situacao = 'concluida'
  if (!itens.length) situacao = 'sem_jornada'
  else if (vencidos) situacao = 'atrasado'
  else if (proxima) situacao = 'em_dia'
  else if (pendentes) situacao = 'falta_agendar'

  return { situacao, total: itens.length, feitos: feitos.length, pendentes, vencidos, proxima, ultima }
}

// ---------- Prévia do pós-operatório (Dr. Rodolpho) ----------

export type Atendimento = {
  data: string // AAAA-MM-DD
  procedimento: string
  status: string
}

export const SESSOES_POS_OPERATORIO = 3

const ROTULO: Record<string, string> = {
  Finalizado: 'Finalizada',
  Agendado: 'Agendada',
  Confirmado: 'Agendada',
  Ncompareceu: 'Não compareceu',
  Cancelado: 'Cancelado',
  Reagendado: 'Reagendado',
}

function dataBr(iso: string) {
  return iso.split('-').reverse().join('/')
}

function numerar(linhas: string[]) {
  return linhas.map((l, i) => `${String(i + 1).padStart(2, '0')}: ${l}`)
}

// Recebe só os atendimentos do paciente com o Dr. Rodolpho. Devolve null se
// não houver cirurgia finalizada.
export function montarPreviaPosOperatorio(atendimentos: Atendimento[]): string | null {
  const ordem = [...atendimentos].sort((a, b) => a.data.localeCompare(b.data))
  const ehCirurgia = (a: Atendimento) => normalizar(a.procedimento).startsWith('cirurgia')
  const cirurgia = ordem.find((a) => ehCirurgia(a) && a.status === 'Finalizado')
  if (!cirurgia) return null

  const consulta = ordem.find(
    (a) => a.data < cirurgia.data && a.status === 'Finalizado' && !ehCirurgia(a)
  )

  // Um registro por dia; reagendamentos e cancelamentos não contam como sessão
  const porDia = new Map<string, string>()
  for (const a of ordem) {
    const nome = normalizar(a.procedimento)
    if (a.data <= cirurgia.data || !/retorno|laser/.test(nome)) continue
    if (a.status === 'Cancelado' || a.status === 'Reagendado') continue
    if (porDia.get(a.data) !== 'Finalizado') porDia.set(a.data, a.status)
  }
  const posteriores = [...porDia].map(([data, status]) => `${dataBr(data)} — ${ROTULO[status] ?? status}`)

  const sessoes = posteriores.slice(0, SESSOES_POS_OPERATORIO)
  while (sessoes.length < SESSOES_POS_OPERATORIO) sessoes.push('A agendar')
  const retornos = posteriores.slice(SESSOES_POS_OPERATORIO)

  return [
    'CONSULTAS — DR. RODOLPHO',
    ...numerar([consulta ? `${dataBr(consulta.data)} — Finalizada` : 'Sem registro na agenda']),
    '',
    'CIRURGIA',
    ...numerar([`${dataBr(cirurgia.data)} — Finalizada`]),
    '',
    'SESSÕES DE PÓS-OPERATÓRIO',
    ...numerar(sessoes),
    '',
    'RETORNO PÓS-OPERATÓRIO',
    ...numerar(retornos.length ? retornos : ['A agendar']),
  ].join('\n')
}
