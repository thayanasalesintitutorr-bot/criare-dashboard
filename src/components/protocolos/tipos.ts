// Tipos, listas e contas usados pela página de protocolos e pelo quadro

export type Protocolo = {
  id: string
  nome: string
  produtos_kommo: string[]
  duracao_semanas: number
  etapas: string[]
  checklist_padrao: string[]
  cor: string | null
  ativo: boolean
}

export type OcorrenciaChecklist = { data: string | null; execucao: 'agendado' | 'realizado' | null }
export type ChecklistItem = {
  item: string
  status: 'pendente' | 'concluido'
  ocorrencias?: OcorrenciaChecklist[]
}
export type Observacao = { texto: string; criado_em: string }

export type PacienteProtocolo = {
  id: string
  nome_paciente: string
  protocolo_id: string | null
  protocolo: { id: string; nome: string; duracao_semanas: number; cor: string | null; etapas: string[] } | null
  medico: string | null
  kommo_lead_id: number | null
  data_inicio: string | null
  semana_atual: number
  etapa_atual: string | null
  status: string
  adesao_percent: number | null
  ultimo_contato: string | null
  proxima_acao: string | null
  proxima_acao_responsavel: string | null
  proxima_acao_prazo: string | null
  proxima_acao_prioridade: string | null
  saldo_contratado: number | null
  saldo_realizado: number | null
  checklist: ChecklistItem[]
  observacoes: Observacao[]
  ativo: boolean
  atualizado_em: string
}

export type VendaPendente = {
  kommoLeadId: number
  nomePaciente: string
  medico: string | null
  produto: string | null
  valor: number | string | null
  fechadoEm: string | null
  protocoloId: string | null
  protocoloNome: string | null
}

export const ETAPAS_PADRAO = ['Onboarding', 'Em tratamento', 'Acompanhamento', 'Finalizado']

export const STATUS_OPCOES: { value: string; label: string }[] = [
  { value: 'onboarding', label: 'Onboarding' },
  { value: 'no_prazo', label: 'No prazo' },
  { value: 'atrasado', label: 'Atrasado' },
  { value: 'critico', label: 'Crítico' },
  { value: 'finalizado', label: 'Finalizado' },
]

export const PRIORIDADE_OPCOES = [
  { value: 'baixa', label: 'Baixa' },
  { value: 'media', label: 'Média' },
  { value: 'alta', label: 'Alta' },
]

export function statusInfo(status: string) {
  switch (status) {
    case 'no_prazo':
      return { label: 'No prazo', className: 'bg-[var(--success)]/10 text-[var(--success)]' }
    case 'atrasado':
      return { label: 'Atrasado', className: 'bg-[var(--warning)]/10 text-[var(--warning)]' }
    case 'critico':
      return { label: 'Crítico', className: 'bg-[var(--danger)]/10 text-[var(--danger)]' }
    case 'finalizado':
      return { label: 'Finalizado', className: 'bg-[var(--muted-foreground)]/10 text-[var(--muted-foreground)]' }
    default:
      return { label: 'Onboarding', className: 'bg-[var(--accent)]/10 text-[var(--accent)]' }
  }
}

export function formatDate(iso: string | null) {
  if (!iso) return '—'
  const data = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(data.getTime())) return '—'
  return data.toLocaleDateString('pt-BR')
}

export function diasDesde(iso: string | null) {
  if (!iso) return null
  const data = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(data.getTime())) return null
  return Math.floor((Date.now() - data.getTime()) / (1000 * 60 * 60 * 24))
}

export function diasEntre(isoA: string | null, isoB: string | null) {
  if (!isoA || !isoB) return null
  const a = new Date(`${isoA}T00:00:00`)
  const b = new Date(`${isoB}T00:00:00`)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24))
}

export function prazoFinalTratamento(paciente: PacienteProtocolo): Date | null {
  if (!paciente.data_inicio || !paciente.protocolo?.duracao_semanas) return null
  const inicio = new Date(`${paciente.data_inicio}T00:00:00`)
  if (Number.isNaN(inicio.getTime())) return null
  return new Date(inicio.getTime() + paciente.protocolo.duracao_semanas * 7 * 24 * 60 * 60 * 1000)
}

// Positivo = dias além do prazo, negativo = dias restantes, null = sem dados pra calcular
export function diasAposPrazo(paciente: PacienteProtocolo): number | null {
  const prazo = prazoFinalTratamento(paciente)
  if (!prazo) return null
  return Math.floor((Date.now() - prazo.getTime()) / (1000 * 60 * 60 * 24))
}

export function hojeISO() {
  return new Date().toISOString().slice(0, 10)
}

export function formatMoney(v: number | string | null) {
  const n = Number(v || 0)
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

export function etapaEfetiva(paciente: PacienteProtocolo, etapas: string[]) {
  if (paciente.etapa_atual && etapas.includes(paciente.etapa_atual)) return paciente.etapa_atual
  return etapas[0]
}

export const REGEX_QUANTIDADE_ITEM =
  /(\d+)\s*(sessões?|sessão|doses?|dose|consultas?|consulta|protocolos?|protocolo|unidades?|unidade|retoques?|retoque)/i

export function quantidadeDoItem(texto: string): number {
  const match = texto.match(REGEX_QUANTIDADE_ITEM)
  return match ? Number(match[1]) : 0
}

// Linhas de data a mostrar no item: o pacote contratado ou, se houver mais
// datas lançadas (cortesias) ou um item único com data, todas as lançadas
export function linhasDoItem(item: ChecklistItem): number {
  const lancadas = item.ocorrencias?.length ?? 0
  const contratadas = quantidadeDoItem(item.item)
  return lancadas > 0 || contratadas > 1 ? Math.max(contratadas, lancadas) : 0
}
