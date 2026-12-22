'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CalendarClock, CalendarDays, CheckCircle2, ExternalLink, FileQuestion, Loader2, Search, Stethoscope, ThumbsUp, X } from 'lucide-react'
import { hojeBrasilia, lerJornada, resumirJornada, type ResumoJornada, type SecaoJornada, type Situacao, type StatusItem } from '@/lib/jornada'
import { GraficosJornadas } from './graficos-jornadas'
import { agruparPorProtocolo, CartoesProtocolo, Gaveta } from './saude-protocolos'

export type PacienteJornada = {
  chave: string
  leadId: number
  nome: string
  medico: string | null
  produtos: string[]
  encerrado: boolean
  cancelado: boolean
  jornada: string | null
  previa: string | null
}

type Ficha = PacienteJornada & { secoes: SecaoJornada[]; resumo: ResumoJornada; ehPrevia: boolean }

const SITUACOES: { id: Situacao; rotulo: string; explica: string; cor: string; icone: typeof ThumbsUp }[] = [
  { id: 'atrasado', rotulo: 'Atrasado', explica: 'Falta ou data que passou sem baixa', cor: 'var(--danger)', icone: AlertTriangle },
  { id: 'falta_agendar', rotulo: 'Falta agendar', explica: 'Tem sessão pendente e nenhuma data', cor: 'var(--warning)', icone: CalendarClock },
  { id: 'em_dia', rotulo: 'Em dia', explica: 'Próxima data já marcada', cor: 'var(--success)', icone: ThumbsUp },
  { id: 'sem_jornada', rotulo: 'Sem jornada', explica: 'Ninguém preencheu ainda', cor: 'var(--muted-foreground)', icone: FileQuestion },
  { id: 'concluida', rotulo: 'Concluído', explica: 'Protocolo encerrado', cor: 'var(--accent)', icone: CheckCircle2 },
]

const COR_ITEM: Record<StatusItem, string> = {
  finalizada: 'var(--success)',
  agendada: 'var(--accent)',
  faltou: 'var(--danger)',
  cancelada: 'var(--warning)',
  a_agendar: 'var(--warning)',
  outro: 'var(--muted-foreground)',
}

const dataBr = (iso: string) => iso.split('-').reverse().join('/')

const linkKommo = (leadId: number) => `https://grupodrrodolphoreis.kommo.com/leads/detail/${leadId}`

function fundo(cor: string) {
  return { color: cor, backgroundColor: `color-mix(in srgb, ${cor} 12%, transparent)` }
}

function montarFicha(p: PacienteJornada, hoje: string): Ficha {
  const texto = p.jornada || p.previa
  const secoes = texto ? lerJornada(texto) : []
  const resumo = resumirJornada(secoes, hoje)
  if (p.cancelado) resumo.situacao = 'cancelada'
  else if (p.encerrado) resumo.situacao = 'concluida'
  return { ...p, secoes, resumo, ehPrevia: !p.jornada && Boolean(p.previa) }
}

function Selo({ situacao }: { situacao: Situacao }) {
  const s = SITUACOES.find((x) => x.id === situacao)
  return (
    <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black" style={fundo(s?.cor ?? 'var(--muted-foreground)')}>
      {s?.rotulo ?? 'Cancelado'}
    </span>
  )
}

function Cartao({ ficha, onClick }: { ficha: Ficha; onClick: () => void }) {
  const { resumo } = ficha
  const percentual = resumo.total ? Math.round((resumo.feitos / resumo.total) * 100) : 0

  return (
    <button
      onClick={onClick}
      className="flex flex-col gap-2.5 rounded-2xl border border-[color:var(--border)] bg-[var(--metric-card)] p-4 text-left transition hover:border-[var(--accent)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-black text-[var(--foreground)]">{ficha.nome}</p>
          <p className="truncate text-[10px] font-bold text-[var(--muted-foreground)]">
            {[ficha.produtos[0], ficha.medico].filter(Boolean).join(' · ') || 'Sem produto informado'}
          </p>
        </div>
        <Selo situacao={resumo.situacao} />
      </div>

      {resumo.total > 0 ? (
        <>
          <div>
            <div className="mb-1 flex justify-between text-[10px] font-bold text-[var(--muted-foreground)]">
              <span>{resumo.feitos} de {resumo.total} feitos</span>
              <span>{percentual}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--card)]">
              <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${percentual}%` }} />
            </div>
          </div>
          <p className="text-[11px] font-bold text-[var(--foreground)]">
            {resumo.proxima
              ? `Próxima: ${dataBr(resumo.proxima.data)}`
              : resumo.ultima
                ? `Última: ${dataBr(resumo.ultima)} · sem próxima data`
                : 'Sem data marcada'}
          </p>
          <div className="flex flex-wrap gap-1.5 text-[10px] font-black">
            {resumo.vencidos > 0 && <span className="rounded-md px-1.5 py-0.5" style={fundo('var(--danger)')}>{resumo.vencidos} em atraso</span>}
            {resumo.pendentes > 0 && <span className="rounded-md px-1.5 py-0.5" style={fundo('var(--warning)')}>{resumo.pendentes} a repor ou marcar</span>}
            {resumo.proxima?.aviso && <span className="rounded-md px-1.5 py-0.5" style={fundo('var(--danger)')}>{resumo.proxima.aviso}</span>}
            {ficha.ehPrevia && <span className="rounded-md px-1.5 py-0.5" style={fundo('var(--accent)')}>Prévia da agenda</span>}
          </div>
        </>
      ) : (
        <p className="text-[11px] font-bold text-[var(--muted-foreground)]">Sem datas registradas.</p>
      )}
    </button>
  )
}

function Detalhe({ ficha, onClose }: { ficha: Ficha; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={onClose}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-md overflow-y-auto border-l border-[color:var(--border)] bg-[var(--card)] p-5"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-black text-[var(--foreground)]">{ficha.nome}</h2>
            <p className="text-[11px] font-bold text-[var(--muted-foreground)]">
              {[...ficha.produtos, ficha.medico].filter(Boolean).join(' · ')}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Selo situacao={ficha.resumo.situacao} />
              {ficha.leadId > 0 && (
                <a
                  href={linkKommo(ficha.leadId)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-[11px] font-black text-[var(--accent)]"
                >
                  Abrir no Kommo <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="text-[var(--muted-foreground)]">
            <X size={18} />
          </button>
        </div>

        {ficha.ehPrevia && (
          <p className="mb-4 rounded-xl px-3 py-2 text-[11px] font-bold" style={fundo('var(--accent)')}>
            Prévia montada pela agenda da Amplimed. Ainda não foi gravada no Kommo.
          </p>
        )}

        {ficha.secoes.length === 0 && (
          <p className="text-xs font-semibold text-[var(--muted-foreground)]">
            Este paciente ainda não tem jornada. Preencha o campo Descritivo no lead dele.
          </p>
        )}

        {ficha.secoes.map((secao, i) => (
          <section key={`${secao.titulo}-${i}`} className="mb-4">
            <h3 className="mb-2 text-[10px] font-black uppercase tracking-wide text-[var(--muted-foreground)]">
              {secao.titulo}
            </h3>
            <ul className="space-y-1.5">
              {secao.itens.map((item, j) => (
                <li key={j} className="flex items-center gap-2.5 rounded-xl bg-[var(--metric-card)] px-3 py-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: COR_ITEM[item.status] }} />
                  <span className="text-[12px] font-black text-[var(--foreground)]">
                    {item.data ? dataBr(item.data) : 'Sem data'}
                  </span>
                  <span className="ml-auto text-[10px] font-black" style={{ color: COR_ITEM[item.status] }}>
                    {item.texto}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </aside>
    </div>
  )
}

export function VisaoJornadas({
  onBloqueado,
  barra,
}: {
  onBloqueado: () => void
  barra: (direita?: ReactNode) => ReactNode
}) {
  const [pacientes, setPacientes] = useState<PacienteJornada[] | null>(null)
  const [agendaAte, setAgendaAte] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState<Situacao | ''>('')
  const [medico, setMedico] = useState('')
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<string | null>(null)
  const [grupo, setGrupo] = useState<{ titulo: string; chaves: string[] } | null>(null)
  const lista = useRef<HTMLDivElement>(null)

  // Escolher uma situação no gráfico leva até a lista já filtrada
  function escolherSituacao(s: Situacao | '') {
    setFiltro(s)
    if (s) lista.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  useEffect(() => {
    let vivo = true
    fetch('/api/pacientes-protocolo/jornadas')
      .then(async (res) => {
        const json = await res.json().catch(() => ({}))
        if (!vivo) return
        if (json.locked) return onBloqueado()
        if (!json.ok) return setErro(json.error || 'Não foi possível carregar as jornadas.')
        setPacientes(json.pacientes)
        setAgendaAte(json.agendaAte)
      })
      .catch(() => vivo && setErro('Não foi possível carregar as jornadas.'))
    return () => {
      vivo = false
    }
  }, [onBloqueado])

  const fichas = useMemo(() => {
    const hoje = hojeBrasilia()
    return (pacientes ?? []).map((p) => montarFicha(p, hoje))
  }, [pacientes])

  const medicos = useMemo(
    () => [...new Set(fichas.map((f) => f.medico).filter(Boolean))].sort() as string[],
    [fichas]
  )

  const doMedico = fichas.filter((f) => !medico || f.medico === medico)
  const ordem = SITUACOES.map((s) => s.id)
  const porUrgencia = (a: Ficha, b: Ficha) =>
    ordem.indexOf(a.resumo.situacao) - ordem.indexOf(b.resumo.situacao) || a.nome.localeCompare(b.nome)

  const termo = busca.trim().toLowerCase()
  const protocolos = agruparPorProtocolo(doMedico)
  const protocolosVisiveis = protocolos.filter(
    ([nome, lista]) => !termo || nome.toLowerCase().includes(termo) || lista.some((f) => f.nome.toLowerCase().includes(termo))
  )
  const encontrados = termo
    ? doMedico.filter((f) => f.nome.toLowerCase().includes(termo) && (!filtro || f.resumo.situacao === filtro)).sort(porUrgencia)
    : []
  const doGrupo = grupo ? fichas.filter((f) => grupo.chaves.includes(f.chave)).sort(porUrgencia) : []
  const abrirGrupo = (titulo: string, lista: Ficha[]) => setGrupo({ titulo, chaves: lista.map((f) => f.chave) })
  const selecionada = fichas.find((f) => f.chave === aberto)

  if (erro) {
    return (
      <div className="space-y-4">
        {barra()}
        <p className="rounded-xl px-3 py-2 text-xs font-bold" style={fundo('var(--danger)')}>{erro}</p>
      </div>
    )
  }

  if (!pacientes) {
    return (
      <div className="space-y-4">
        {barra()}
        <div className="flex justify-center py-16 text-[var(--muted-foreground)]">
          <Loader2 className="animate-spin" size={22} />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {barra(
        <>
          {agendaAte && (
            <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--muted-foreground)]">
              <CalendarDays size={13} />
              Agenda da Amplimed até {dataBr(agendaAte)}
            </span>
          )}
          <label className="flex items-center gap-2 rounded-xl border border-[color:var(--border)] bg-[var(--card)] pl-3 focus-within:border-[var(--accent)]">
            <Stethoscope size={14} className="text-[var(--accent)]" />
            <select
              value={medico}
              onChange={(e) => setMedico(e.target.value)}
              aria-label="Filtrar por médico"
              className="cursor-pointer rounded-xl bg-transparent py-2 pr-2 text-xs font-black text-[var(--foreground)] outline-none"
            >
              <option value="">Todos os médicos</option>
              {medicos.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
        </>
      )}

      <GraficosJornadas
        fichas={doMedico}
        situacoes={SITUACOES}
        hoje={hojeBrasilia()}
        filtro={filtro}
        onFiltro={escolherSituacao}
        medico={medico}
        onAbrir={abrirGrupo}
      />

      <div ref={lista} className="flex scroll-mt-20 flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h3 className="text-[18px] font-black text-[var(--foreground)]">Saúde por protocolo</h3>
          <p className="text-[11px] font-bold text-[var(--muted-foreground)]">
            {protocolosVisiveis.length} protocolo{protocolosVisiveis.length === 1 ? '' : 's'}
            {medico ? ` de ${medico}` : ''} · clique para ver os pacientes. Quem tem dois protocolos conta nos dois.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {filtro && (
            <button onClick={() => setFiltro('')} className="flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-black text-white">
              {SITUACOES.find((x) => x.id === filtro)?.rotulo} <X size={13} />
            </button>
          )}
          <label className="flex min-w-[240px] items-center gap-2 rounded-xl border border-[color:var(--border)] bg-[var(--card)] px-3 py-2 focus-within:border-[var(--accent)]">
            <Search size={14} className="text-[var(--muted-foreground)]" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar protocolo ou paciente"
              className="w-full bg-transparent text-xs font-bold text-[var(--foreground)] outline-none"
            />
          </label>
        </div>
      </div>

      <CartoesProtocolo
        grupos={protocolosVisiveis}
        situacoes={SITUACOES}
        filtro={filtro}
        onAbrir={(nome, lista) => {
          const situacao = SITUACOES.find((x) => x.id === filtro)
          abrirGrupo(situacao ? `${nome} · ${situacao.rotulo}` : nome, lista)
        }}
      />

      {encontrados.length > 0 && (
        <>
          <h3 className="pt-2 text-[14px] font-black text-[var(--foreground)]">Pacientes encontrados</h3>
          <div className="grid grid-cols-1 gap-3 @md:grid-cols-2 @lg:grid-cols-3">
            {encontrados.map((f) => (
              <Cartao key={f.chave} ficha={f} onClick={() => setAberto(f.chave)} />
            ))}
          </div>
        </>
      )}

      {grupo && (
        <Gaveta titulo={grupo.titulo} total={doGrupo.length} onClose={() => setGrupo(null)}>
          {doGrupo.map((f) => (
            <Cartao key={f.chave} ficha={f} onClick={() => setAberto(f.chave)} />
          ))}
        </Gaveta>
      )}

      {selecionada && <Detalhe ficha={selecionada} onClose={() => setAberto(null)} />}
    </div>
  )
}
