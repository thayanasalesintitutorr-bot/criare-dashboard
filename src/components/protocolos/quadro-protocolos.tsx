'use client'

// Quadro de acompanhamento: números do topo, escolha do protocolo, trilha de
// etapas e as colunas em que os pacientes são arrastados.

import { useState } from 'react'
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { motion } from 'framer-motion'
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronDown, Clock, Loader2, MoveRight, Sparkles } from 'lucide-react'
import {
  diasAposPrazo,
  diasDesde,
  ETAPAS_PADRAO,
  etapaEfetiva,
  formatDate,
  formatMoney,
  STATUS_OPCOES,
  statusInfo,
  type PacienteProtocolo,
  type Protocolo,
  type VendaPendente,
} from './tipos'

type Kpis = {
  vendidos: number
  pendentesConfirmacao: number
  ativos: number
  encerrados: number
  acaoHoje: number
  emAtencao: number
  semContato: number
  adesaoMedia: number
}

const VENDAS_VISIVEIS = 5

const campo =
  'rounded-xl border border-[color:var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-black text-[var(--foreground)] outline-none focus:border-[var(--accent)]'

const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter((p) => p.length > 2)
    .filter((_, i, l) => i === 0 || i === l.length - 1)
    .map((p) => p[0].toUpperCase())
    .join('') || nome.slice(0, 2).toUpperCase()

function Avatar({ nome }: { nome: string }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D4AD0] to-[#A585F5] text-[11px] font-black text-white">
      {iniciais(nome)}
    </span>
  )
}

function Numeros({ kpis }: { kpis: Kpis }) {
  const grandes = [
    { rotulo: 'Protocolos vendidos', valor: kpis.vendidos, apoio: 'confirmados e a confirmar' },
    { rotulo: 'Aguardando confirmação', valor: kpis.pendentesConfirmacao, apoio: 'vendas para colocar no quadro' },
    { rotulo: 'Em acompanhamento', valor: kpis.ativos, apoio: 'pacientes ativos' },
    { rotulo: 'Adesão média', valor: `${kpis.adesaoMedia}%`, apoio: 'dos pacientes ativos' },
  ]
  const alertas = [
    { rotulo: 'Ação prevista hoje', valor: kpis.acaoHoje, icone: CalendarClock, cor: 'var(--accent)' },
    { rotulo: 'Em atenção', valor: kpis.emAtencao, icone: AlertTriangle, cor: 'var(--danger)' },
    { rotulo: 'Sem contato há 7+ dias', valor: kpis.semContato, icone: Clock, cor: 'var(--warning)' },
    { rotulo: 'Encerrados', valor: kpis.encerrados, icone: CheckCircle2, cor: 'var(--success)' },
  ]

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-px rounded-[24px] bg-gradient-to-br from-[#4F2FB0] via-[#7450D6] to-[#A585F5] p-2 @3xl:grid-cols-4">
        {grandes.map((n, i) => (
          <motion.div key={n.rotulo} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className="p-4 text-white">
            <p className="text-[11px] font-black uppercase tracking-[0.1em] opacity-85">{n.rotulo}</p>
            <p className="my-1 text-[44px] font-black leading-none tracking-[-0.04em]">{n.valor}</p>
            <p className="text-[11px] font-bold opacity-85">{n.apoio}</p>
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        {alertas.map(({ rotulo, valor, icone: Icone, cor }) => (
          <div key={rotulo} className="flex items-center gap-3 rounded-2xl border border-[color:var(--border)] bg-[var(--card)] px-4 py-3">
            <span className="rounded-xl p-2" style={{ color: cor, backgroundColor: `color-mix(in srgb, ${cor} 13%, transparent)` }}>
              <Icone size={16} />
            </span>
            <span className="min-w-0 flex-1 text-[11px] font-black leading-tight text-[var(--muted-foreground)]">{rotulo}</span>
            <span className="text-[22px] font-black text-[var(--foreground)]">{valor}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Escolha({
  protocolos,
  selecionadoId,
  ativos,
  pendentes,
  onSelecionar,
}: {
  protocolos: Protocolo[]
  selecionadoId: string
  ativos: Map<string, number>
  pendentes: Map<string, number>
  onSelecionar: (id: string) => void
}) {
  const [todos, setTodos] = useState(false)
  const movimento = (p: Protocolo) => (ativos.get(p.id) || 0) + (pendentes.get(p.id) || 0)
  const ordenados = [...protocolos].sort((a, b) => movimento(b) - movimento(a) || a.nome.localeCompare(b.nome))
  const vazios = ordenados.filter((p) => !movimento(p) && p.id !== selecionadoId).length
  const visiveis = todos ? ordenados : ordenados.filter((p) => movimento(p) || p.id === selecionadoId)

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h3 className="text-[18px] font-black text-[var(--foreground)]">Escolha o protocolo</h3>
        {vazios > 0 && (
          <button onClick={() => setTodos((v) => !v)} className="flex items-center gap-1 text-[11px] font-black text-[var(--accent)]">
            {todos ? 'Esconder os sem pacientes' : `Mostrar os ${vazios} sem pacientes`}
            <ChevronDown size={14} className={todos ? 'rotate-180' : ''} />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-5">
        {visiveis.map((p) => {
          const marcado = p.id === selecionadoId
          const aConfirmar = pendentes.get(p.id) || 0
          return (
            <button
              key={p.id}
              onClick={() => onSelecionar(p.id)}
              aria-pressed={marcado}
              className={`flex min-w-0 flex-col justify-between gap-3 rounded-[20px] border p-4 text-left transition hover:-translate-y-0.5 ${
                marcado
                  ? 'border-transparent bg-gradient-to-br from-[#5B3AC0] to-[#8F6CEB] text-white'
                  : 'border-[color:var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--accent)]'
              }`}
            >
              <span className="text-[12px] font-black leading-snug">{p.nome}</span>
              <span className="flex flex-wrap items-end justify-between gap-2">
                <span className="text-[30px] font-black leading-none tracking-[-0.03em]">
                  {ativos.get(p.id) || 0}
                  <span className="ml-1.5 text-[10px] font-bold tracking-normal opacity-75">ativos</span>
                </span>
                {aConfirmar > 0 && (
                  <span className="rounded-full bg-[var(--danger)] px-2 py-0.5 text-[10px] font-black text-white">{aConfirmar} a confirmar</span>
                )}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function CartaoVenda({ venda, onConfirmar }: { venda: VendaPendente; onConfirmar: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--accent)] bg-[var(--card)] p-3.5">
      <p className="mb-2 flex items-center gap-1 text-[9px] font-black uppercase tracking-[0.1em] text-[var(--accent)]">
        <Sparkles size={11} /> Venda nova
      </p>
      <div className="flex items-center gap-2.5">
        <Avatar nome={venda.nomePaciente} />
        <div className="min-w-0">
          <p className="truncate text-[12px] font-black text-[var(--foreground)]">{venda.nomePaciente}</p>
          <p className="truncate text-[10px] font-bold text-[var(--muted-foreground)]">{venda.medico || 'Sem médico'}</p>
        </div>
      </div>
      <div className="mt-2.5 flex items-end justify-between gap-2">
        <span className="text-[10px] font-bold text-[var(--muted-foreground)]">
          Fechou em {formatDate(venda.fechadoEm?.slice(0, 10) || null)}
          {venda.kommoLeadId ? ` · #${venda.kommoLeadId}` : ''}
        </span>
        <span className="text-[15px] font-black text-[var(--foreground)]">{formatMoney(venda.valor)}</span>
      </div>
      <button onClick={onConfirmar} className="mt-2.5 w-full rounded-xl bg-[var(--accent)] px-2 py-2 text-[11px] font-black text-white transition hover:brightness-110">
        Confirmar acompanhamento
      </button>
    </div>
  )
}

function CartaoPaciente({ paciente, onClick }: { paciente: PacienteProtocolo; onClick: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: paciente.id })
  const info = statusInfo(paciente.status)
  const atraso = paciente.status !== 'finalizado' ? diasAposPrazo(paciente) : null
  const semanas = paciente.protocolo?.duracao_semanas || 0
  const percentual = paciente.adesao_percent ?? (semanas ? Math.min(100, Math.round((paciente.semana_atual / semanas) * 100)) : 0)
  const contato = diasDesde(paciente.ultimo_contato)

  return (
    <div
      ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 10, position: 'relative' } : undefined}
      {...listeners}
      {...attributes}
      onClick={onClick}
      className={`cursor-grab touch-none rounded-2xl border border-[color:var(--border)] bg-[var(--card)] p-3.5 active:cursor-grabbing ${
        isDragging ? 'opacity-60' : 'transition hover:border-[var(--accent)]'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <Avatar nome={paciente.nome_paciente} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-black text-[var(--foreground)]">{paciente.nome_paciente}</p>
          <p className="truncate text-[10px] font-bold text-[var(--muted-foreground)]">{paciente.medico || 'Sem médico'}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black ${info.className}`}>{info.label}</span>
      </div>

      <div className="mt-3 flex justify-between text-[10px] font-bold text-[var(--muted-foreground)]">
        <span>{semanas ? `Semana ${paciente.semana_atual} de ${semanas}` : 'Sem duração definida'}</span>
        <span>{percentual}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--background)]">
        <div className="h-full rounded-full bg-gradient-to-r from-[#6D4AD0] to-[#A585F5]" style={{ width: `${percentual}%` }} />
      </div>

      {paciente.proxima_acao && (
        <p className="mt-2.5 flex items-center gap-1.5 text-[10px] font-black text-[var(--accent)]">
          <MoveRight size={12} className="shrink-0" />
          <span className="truncate">{paciente.proxima_acao}</span>
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
        <span className={contato === null || contato > 7 ? 'text-[var(--warning)]' : 'text-[var(--muted-foreground)]'}>
          {contato === null ? 'Sem contato registrado' : contato <= 0 ? 'Contato hoje' : `Contato há ${contato} dia${contato === 1 ? '' : 's'}`}
        </span>
        {atraso !== null && atraso > 0 && (
          <span className="ml-auto rounded-full bg-[var(--danger)] px-2 py-0.5 text-[9px] font-black text-white">{atraso}d atrasado</span>
        )}
      </div>
    </div>
  )
}

function Coluna({
  numero,
  etapa,
  pacientes,
  vendas,
  onSelecionar,
  onConfirmar,
}: {
  numero: number
  etapa: string
  pacientes: PacienteProtocolo[]
  vendas: VendaPendente[]
  onSelecionar: (p: PacienteProtocolo) => void
  onConfirmar: (v: VendaPendente) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: etapa })
  const [todas, setTodas] = useState(false)
  const mostradas = todas ? vendas : vendas.slice(0, VENDAS_VISIVEIS)

  return (
    <div
      ref={setNodeRef}
      className={`min-w-[250px] flex-1 rounded-[22px] border p-3 transition-colors ${
        isOver ? 'border-[var(--accent)] bg-[var(--accent)]/10' : 'border-[color:var(--border)] bg-[var(--accent)]/5'
      }`}
    >
      <div className="mb-3 flex items-center gap-2.5 px-1">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[12px] font-black text-white">{numero}</span>
        <h4 className="min-w-0 flex-1 truncate text-[13px] font-black text-[var(--foreground)]">{etapa}</h4>
        <span className="rounded-full bg-[var(--card)] px-2.5 py-0.5 text-[11px] font-black text-[var(--foreground)]">{pacientes.length + vendas.length}</span>
      </div>

      <div className="space-y-2.5">
        {mostradas.map((v) => (
          <CartaoVenda key={v.kommoLeadId} venda={v} onConfirmar={() => onConfirmar(v)} />
        ))}
        {vendas.length > VENDAS_VISIVEIS && (
          <button onClick={() => setTodas((v) => !v)} className="w-full rounded-xl py-1.5 text-[11px] font-black text-[var(--accent)]">
            {todas ? 'Mostrar menos' : `Ver mais ${vendas.length - VENDAS_VISIVEIS} vendas`}
          </button>
        )}
        {pacientes.map((p) => (
          <CartaoPaciente key={p.id} paciente={p} onClick={() => onSelecionar(p)} />
        ))}
        {pacientes.length === 0 && vendas.length === 0 && (
          <p className="rounded-2xl border border-dashed border-[color:var(--border)] px-3 py-8 text-center text-[11px] font-bold text-[var(--muted-foreground)]">
            Arraste um paciente para cá
          </p>
        )}
      </div>
    </div>
  )
}

export function QuadroProtocolos({
  protocolos,
  selecionadoId,
  onSelecionar,
  pacientes,
  ativos,
  pendentes,
  vendas,
  kpis,
  medicos,
  filtroMedico,
  onFiltroMedico,
  filtroStatus,
  onFiltroStatus,
  carregando,
  erro,
  onMoverEtapa,
  onAbrirPaciente,
  onConfirmarVenda,
}: {
  protocolos: Protocolo[]
  selecionadoId: string
  onSelecionar: (id: string) => void
  pacientes: PacienteProtocolo[]
  ativos: Map<string, number>
  pendentes: Map<string, number>
  vendas: VendaPendente[]
  kpis: Kpis
  medicos: string[]
  filtroMedico: string
  onFiltroMedico: (v: string) => void
  filtroStatus: string
  onFiltroStatus: (v: string) => void
  carregando: boolean
  erro: string
  onMoverEtapa: (pacienteId: string, etapa: string) => void
  onAbrirPaciente: (p: PacienteProtocolo) => void
  onConfirmarVenda: (v: VendaPendente) => void
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))
  const protocolo = protocolos.find((p) => p.id === selecionadoId) || null
  const etapas = protocolo?.etapas.length ? protocolo.etapas : ETAPAS_PADRAO

  function aoSoltar({ active, over }: DragEndEvent) {
    if (!over) return
    const paciente = pacientes.find((p) => p.id === String(active.id))
    if (paciente && etapaEfetiva(paciente, etapas) !== String(over.id)) onMoverEtapa(paciente.id, String(over.id))
  }

  return (
    <div className="space-y-6">
      <Numeros kpis={kpis} />

      {protocolos.length === 0 ? (
        <p className="rounded-[24px] border border-[color:var(--border)] bg-[var(--card)] py-12 text-center text-xs font-semibold text-[var(--muted-foreground)]">
          Nenhum protocolo cadastrado ainda. Use &ldquo;Gerenciar protocolos&rdquo; para criar o primeiro.
        </p>
      ) : (
        <>
          <Escolha protocolos={protocolos} selecionadoId={selecionadoId} ativos={ativos} pendentes={pendentes} onSelecionar={onSelecionar} />

          {protocolo && (
            <div className="rounded-[24px] border border-[color:var(--border)] bg-[var(--card)] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[18px] font-black text-[var(--foreground)]">{protocolo.nome}</h3>
                  <p className="text-[11px] font-bold text-[var(--muted-foreground)]">
                    {protocolo.duracao_semanas} semanas
                    {protocolo.produtos_kommo.length > 0 && ` · no Kommo: ${protocolo.produtos_kommo.join(', ')}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select value={filtroMedico} onChange={(e) => onFiltroMedico(e.target.value)} aria-label="Filtrar por médico" className={campo}>
                    <option value="">Todos os médicos</option>
                    {medicos.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <select value={filtroStatus} onChange={(e) => onFiltroStatus(e.target.value)} aria-label="Filtrar por status" className={campo}>
                    <option value="">Todos os status</option>
                    {STATUS_OPCOES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <ol className="mt-5 flex">
                {etapas.map((etapa, i) => {
                  const qtd = pacientes.filter((p) => etapaEfetiva(p, etapas) === etapa).length + (i === 0 ? vendas.length : 0)
                  return (
                    <li key={etapa} className="relative flex min-w-0 flex-1 flex-col items-center text-center">
                      {i > 0 && <span className="absolute right-1/2 top-4 h-[3px] w-full bg-[var(--accent)]/20" />}
                      <span
                        className={`relative flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-black ${
                          qtd ? 'bg-[var(--accent)] text-white' : 'border-2 border-[var(--accent)]/30 bg-[var(--card)] text-[var(--muted-foreground)]'
                        }`}
                      >
                        {qtd}
                      </span>
                      <span className="mt-1.5 w-full truncate px-1 text-[10px] font-black text-[var(--muted-foreground)]">{etapa}</span>
                    </li>
                  )
                })}
              </ol>
            </div>
          )}

          {erro && <p className="rounded-xl bg-[var(--danger)]/10 px-3 py-2 text-xs font-bold text-[var(--danger)]">{erro}</p>}

          {carregando ? (
            <div className="flex justify-center py-16 text-[var(--muted-foreground)]">
              <Loader2 className="animate-spin" size={20} />
            </div>
          ) : protocolo ? (
            <DndContext sensors={sensors} onDragEnd={aoSoltar}>
              <div className="flex items-start gap-3 overflow-x-auto pb-2">
                {etapas.map((etapa, i) => (
                  <Coluna
                    key={`${selecionadoId}-${etapa}`}
                    numero={i + 1}
                    etapa={etapa}
                    pacientes={pacientes.filter((p) => etapaEfetiva(p, etapas) === etapa)}
                    vendas={i === 0 ? vendas : []}
                    onSelecionar={onAbrirPaciente}
                    onConfirmar={onConfirmarVenda}
                  />
                ))}
              </div>
            </DndContext>
          ) : null}
        </>
      )}
    </div>
  )
}
