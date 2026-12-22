'use client'

// Gráficos da visão geral de protocolos. Só desenham o que recebem: a conta de
// situação e progresso de cada paciente é feita em lib/jornada.

import { useEffect, useState, type ReactNode } from 'react'
import { animate, motion } from 'framer-motion'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { LucideIcon } from 'lucide-react'
import type { ResumoJornada, SecaoJornada, Situacao } from '@/lib/jornada'
import { agruparPorProtocolo, corNoGrafico } from './saude-protocolos'

export type SituacaoInfo = { id: Situacao; rotulo: string; explica: string; cor: string; icone: LucideIcon }
type Dado = { chave: string; medico: string | null; produtos: string[]; ehPrevia: boolean; secoes: SecaoJornada[]; resumo: ResumoJornada }

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

function somarDias(iso: string, dias: number) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

function Numero({ valor, sufixo = '' }: { valor: number; sufixo?: string }) {
  const [atual, setAtual] = useState(0)
  useEffect(() => {
    const controle = animate(0, valor, { duration: 1.1, ease: 'easeOut', onUpdate: (v) => setAtual(Math.round(v)) })
    return () => controle.stop()
  }, [valor])
  return <>{atual}{sufixo}</>
}

function Quadro({ titulo, apoio, children, className = '' }: { titulo: string; apoio: string; children: ReactNode; className?: string }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className={`min-w-0 rounded-[24px] border border-[color:var(--border)] bg-[var(--card)] p-5 ${className}`}
    >
      <h3 className="text-[14px] font-black text-[var(--foreground)]">{titulo}</h3>
      <p className="mb-4 text-[11px] font-bold text-[var(--muted-foreground)]">{apoio}</p>
      {children}
    </motion.section>
  )
}

function Legenda({ itens }: { itens: { rotulo: string; cor: string }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
      {itens.map((i) => (
        <span key={i.rotulo} className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--muted-foreground)]">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: i.cor }} />
          {i.rotulo}
        </span>
      ))}
    </div>
  )
}

function Destaques({ fichas, hoje }: { fichas: Dado[]; hoje: string }) {
  const ativos = fichas.filter((f) => f.resumo.situacao !== 'concluida' && f.resumo.situacao !== 'cancelada')
  const total = fichas.reduce((s, f) => s + f.resumo.total, 0)
  const feitos = fichas.reduce((s, f) => s + f.resumo.feitos, 0)
  const limite = somarDias(hoje, 7)
  const semana = fichas
    .flatMap((f) => f.secoes.flatMap((s) => s.itens))
    .filter((i) => i.status === 'agendada' && i.data && i.data >= hoje && i.data <= limite).length

  const numeros = [
    { rotulo: 'Em acompanhamento', valor: ativos.length, apoio: 'pacientes com protocolo aberto' },
    { rotulo: 'Protocolo cumprido', valor: total ? Math.round((feitos / total) * 100) : 0, sufixo: '%', apoio: `${feitos} de ${total} atendimentos feitos` },
    { rotulo: 'Em atraso', valor: fichas.filter((f) => f.resumo.situacao === 'atrasado').length, apoio: 'pacientes para ligar' },
    { rotulo: 'Próximos 7 dias', valor: semana, apoio: 'atendimentos marcados' },
  ]

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[24px] bg-gradient-to-br from-[#4F2FB0] via-[#7450D6] to-[#A585F5] p-2 @3xl:grid-cols-4">
      {numeros.map((n, i) => (
        <motion.div
          key={n.rotulo}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.08, duration: 0.4 }}
          className="p-4 text-white"
        >
          <p className="text-[11px] font-black uppercase tracking-[0.1em] opacity-85">{n.rotulo}</p>
          <p className="my-1 text-[44px] font-black leading-none tracking-[-0.04em]">
            <Numero valor={n.valor} sufixo={n.sufixo} />
          </p>
          <p className="text-[11px] font-bold opacity-85">{n.apoio}</p>
        </motion.div>
      ))}
    </div>
  )
}

function Anel({ fichas, situacoes, filtro, onFiltro }: { fichas: Dado[]; situacoes: SituacaoInfo[]; filtro: Situacao | ''; onFiltro: (s: Situacao | '') => void }) {
  const [sobre, setSobre] = useState<Situacao | ''>('')
  const partes = situacoes.map((s) => ({ ...s, qtd: fichas.filter((f) => f.resumo.situacao === s.id).length }))
  const total = partes.reduce((s, p) => s + p.qtd, 0)
  const foco = partes.find((p) => p.id === (sobre || filtro))

  const raio = 82
  const volta = 2 * Math.PI * raio
  const vao = partes.filter((p) => p.qtd > 0).length > 1 ? 3 : 0
  const arcos = partes.map((p, i) => ({
    ...p,
    inicio: total ? (partes.slice(0, i).reduce((s, x) => s + x.qtd, 0) / total) * volta : 0,
    tamanho: total && p.qtd ? Math.max(1, (p.qtd / total) * volta - vao) : 0,
  }))

  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <div className="relative h-[210px] w-[210px] shrink-0">
        <svg viewBox="0 0 210 210" className="h-full w-full -rotate-90" role="img" aria-label="Pacientes por situação">
          {arcos.filter((a) => a.qtd > 0).map((a) => (
            <motion.circle
              key={a.id}
              cx={105}
              cy={105}
              r={raio}
              fill="none"
              style={{ stroke: corNoGrafico(a), cursor: 'pointer' }}
              strokeDashoffset={-a.inicio}
              initial={{ strokeDasharray: `0 ${volta}`, strokeWidth: 24 }}
              animate={{
                strokeDasharray: `${a.tamanho} ${volta}`,
                strokeWidth: foco?.id === a.id ? 34 : 24,
                opacity: foco && foco.id !== a.id ? 0.35 : 1,
              }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
              onMouseEnter={() => setSobre(a.id)}
              onMouseLeave={() => setSobre('')}
              onClick={() => onFiltro(filtro === a.id ? '' : a.id)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[42px] font-black leading-none tracking-[-0.04em] text-[var(--foreground)]">
            {foco ? foco.qtd : <Numero valor={total} />}
          </span>
          <span className="mt-1 text-[11px] font-black text-[var(--muted-foreground)]">{foco ? foco.rotulo : 'pacientes'}</span>
        </div>
      </div>

      <div className="min-w-[210px] flex-1 space-y-1">
        {partes.map((p) => {
          const Icone = p.icone
          return (
            <button
              key={p.id}
              onClick={() => onFiltro(filtro === p.id ? '' : p.id)}
              onMouseEnter={() => setSobre(p.id)}
              onMouseLeave={() => setSobre('')}
              aria-pressed={filtro === p.id}
              title={p.explica}
              className="flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition hover:bg-[var(--background)]"
              style={{ borderColor: filtro === p.id ? p.cor : 'transparent' }}
            >
              <Icone size={15} style={{ color: p.cor }} />
              <span className="text-[12px] font-black text-[var(--foreground)]">{p.rotulo}</span>
              <span className="ml-auto text-[10px] font-bold text-[var(--muted-foreground)]">
                {total ? Math.round((p.qtd / total) * 100) : 0}%
              </span>
              <span className="w-8 text-right text-[15px] font-black text-[var(--foreground)]">{p.qtd}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const SERIES = [
  { id: 'feitos', rotulo: 'Realizados', cor: 'var(--success)' },
  { id: 'marcados', rotulo: 'Marcados', cor: 'var(--accent)' },
  { id: 'atraso', rotulo: 'Falta ou sem baixa', cor: 'var(--danger)' },
] as const

function LinhaDoTempo({ fichas, hoje }: { fichas: Dado[]; hoje: string }) {
  const [ano, mes] = hoje.split('-').map(Number)
  const meses = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(Date.UTC(ano, mes - 1 + (i - 5), 1))
    const anoDoMes = d.getUTCFullYear()
    return {
      chave: d.toISOString().slice(0, 7),
      nome: MESES[d.getUTCMonth()] + (anoDoMes === ano ? '' : `/${String(anoDoMes).slice(2)}`),
      feitos: 0,
      marcados: 0,
      atraso: 0,
    }
  })
  const porChave = new Map(meses.map((m) => [m.chave, m]))

  for (const item of fichas.flatMap((f) => f.secoes.flatMap((s) => s.itens))) {
    const m = item.data ? porChave.get(item.data.slice(0, 7)) : undefined
    if (!m) continue
    if (item.status === 'finalizada') m.feitos++
    else if (item.status === 'faltou') m.atraso++
    else if (item.status === 'agendada') m[item.data! < hoje ? 'atraso' : 'marcados']++
  }

  const atual = meses[5]

  return (
    <>
      <p className="mb-3 rounded-xl bg-[var(--background)] px-3 py-2 text-[12px] font-bold text-[var(--foreground)]">
        Neste mês: <b>{atual.feitos}</b> já feitos, <b>{atual.marcados}</b> ainda marcados e{' '}
        <b style={{ color: atual.atraso ? 'var(--danger)' : undefined }}>{atual.atraso}</b> com falta ou sem baixa.
      </p>
      <Legenda itens={[...SERIES]} />
      <div className="h-[210px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={meses} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="nome" tickLine={false} axisLine={false} tick={{ fontSize: 11, fontWeight: 700, fill: 'var(--muted-foreground)' }} />
            <YAxis width={30} allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fontWeight: 700, fill: 'var(--muted-foreground)' }} />
            <Tooltip
              cursor={{ fill: 'color-mix(in srgb, var(--accent) 8%, transparent)' }}
              contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 12, fontWeight: 700 }}
              labelStyle={{ color: 'var(--foreground)' }}
              itemStyle={{ color: 'var(--foreground)' }}
            />
            {SERIES.map((s) => (
              <Bar key={s.id} dataKey={s.id} name={s.rotulo} stackId="mes" fill={s.cor} stroke="var(--card)" strokeWidth={2} maxBarSize={24} radius={[4, 4, 0, 0]} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

const FAIXAS = [
  { rotulo: 'Ainda não começaram', detalhe: 'nenhum atendimento feito', cabe: (p: number) => p === 0 },
  { rotulo: 'Começando', detalhe: 'fizeram até 25%', cabe: (p: number) => p > 0 && p <= 25 },
  { rotulo: 'Até a metade', detalhe: 'fizeram de 26% a 50%', cabe: (p: number) => p > 25 && p <= 50 },
  { rotulo: 'Passaram da metade', detalhe: 'fizeram de 51% a 75%', cabe: (p: number) => p > 50 && p <= 75 },
  { rotulo: 'Reta final', detalhe: 'fizeram mais de 75%, falta pouco', cabe: (p: number) => p > 75 && p < 100 },
  { rotulo: 'Completaram tudo', detalhe: '100% feito', cabe: (p: number) => p === 100 },
]

function Progresso<T extends Dado>({ fichas, onAbrir }: { fichas: T[]; onAbrir: (titulo: string, lista: T[]) => void }) {
  const comJornada = fichas.filter((f) => f.resumo.total > 0 && f.resumo.situacao !== 'cancelada')
  const semJornada = fichas.filter((f) => f.resumo.total === 0 && f.resumo.situacao !== 'cancelada').length
  const linhas = FAIXAS.map((faixa) => ({
    ...faixa,
    lista: comJornada.filter((f) => faixa.cabe((f.resumo.feitos / f.resumo.total) * 100)),
  }))
  const maior = Math.max(1, ...linhas.map((l) => l.lista.length))

  return (
    <div className="space-y-1">
      {linhas.map((l, i) => (
        <button
          key={l.rotulo}
          disabled={!l.lista.length}
          onClick={() => onAbrir(l.rotulo, l.lista)}
          className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition enabled:hover:bg-[var(--background)] disabled:opacity-50"
        >
          <span className="w-[44%] min-w-0">
            <span className="block text-[12px] font-black text-[var(--foreground)]">{l.rotulo}</span>
            <span className="block text-[10px] font-bold text-[var(--muted-foreground)]">{l.detalhe}</span>
          </span>
          <span className="flex-1">
            <motion.span
              initial={{ width: 0 }}
              animate={{ width: `${(l.lista.length / maior) * 100}%` }}
              transition={{ delay: i * 0.06, duration: 0.6, ease: 'easeOut' }}
              className="block h-3.5 rounded-r bg-gradient-to-r from-[#6D4AD0] to-[#A585F5]"
            />
          </span>
          <span className="w-8 text-right text-[15px] font-black text-[var(--foreground)]">{l.lista.length}</span>
        </button>
      ))}
      {semJornada > 0 && (
        <p className="pt-2 text-[10px] font-bold text-[var(--muted-foreground)]">
          Fora desta conta: {semJornada} paciente{semJornada === 1 ? '' : 's'} sem jornada preenchida.
        </p>
      )}
    </div>
  )
}

// Uma barra por grupo (médico ou protocolo), dividida pela situação dos pacientes
function BarrasPorGrupo<T extends Dado>({
  grupos,
  situacoes,
  onAbrir,
}: {
  grupos: [string, T[]][]
  situacoes: SituacaoInfo[]
  onAbrir: (titulo: string, lista: T[]) => void
}) {
  const maior = Math.max(1, ...grupos.map(([, l]) => l.length))

  return (
    <>
      <Legenda itens={situacoes.map((s) => ({ rotulo: s.rotulo, cor: corNoGrafico(s) }))} />
      <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
        {grupos.map(([nome, lista]) => (
          <button key={nome} onClick={() => onAbrir(nome, lista)} className="block w-full rounded-lg px-1 py-1 text-left transition hover:bg-[var(--background)]">
            <span className="mb-1 flex justify-between gap-2 text-[11px] font-black text-[var(--foreground)]">
              <span className="truncate">{nome}</span>
              <span>{lista.length}</span>
            </span>
            <motion.span
              initial={{ width: 0 }}
              animate={{ width: `${(lista.length / maior) * 100}%` }}
              transition={{ duration: 0.7, ease: 'easeOut' }}
              className="flex h-4 gap-0.5 overflow-hidden rounded-r"
            >
              {situacoes.map((s) => {
                const qtd = lista.filter((f) => f.resumo.situacao === s.id).length
                return qtd ? <span key={s.id} title={`${s.rotulo}: ${qtd}`} style={{ flexGrow: qtd, backgroundColor: corNoGrafico(s) }} /> : null
              })}
            </motion.span>
          </button>
        ))}
      </div>
    </>
  )
}

function porMedico<T extends Dado>(fichas: T[]): [string, T[]][] {
  const grupos = new Map<string, T[]>()
  for (const f of fichas) {
    if (f.resumo.situacao === 'cancelada') continue
    const nome = f.medico || 'Sem médico'
    grupos.set(nome, [...(grupos.get(nome) ?? []), f])
  }
  return [...grupos].sort((a, b) => b[1].length - a[1].length)
}

export function GraficosJornadas<T extends Dado>({
  fichas,
  situacoes,
  hoje,
  filtro,
  onFiltro,
  medico,
  onAbrir,
}: {
  medico: string
  onAbrir: (titulo: string, lista: T[]) => void
  fichas: T[]
  situacoes: SituacaoInfo[]
  hoje: string
  filtro: Situacao | ''
  onFiltro: (s: Situacao | '') => void
}) {
  return (
    <div className="space-y-4">
      <Destaques fichas={fichas} hoje={hoje} />

      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-5">
        <Quadro titulo="Saúde dos protocolos" apoio="Clique numa situação para ver quem são" className="@4xl:col-span-2">
          <Anel fichas={fichas} situacoes={situacoes} filtro={filtro} onFiltro={onFiltro} />
        </Quadro>
        <Quadro titulo="Atendimentos por mês" apoio="Sessões, consultas e retornos das jornadas. Mostra volume, não quem vai bem" className="@4xl:col-span-3">
          <LinhaDoTempo fichas={fichas} hoje={hoje} />
        </Quadro>
      </div>

      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
        <Quadro titulo="Em que etapa os pacientes estão" apoio="Quanto do protocolo cada um já cumpriu. Clique para ver os nomes">
          <Progresso fichas={fichas} onAbrir={onAbrir} />
        </Quadro>
        {medico ? (
          <Quadro titulo="Saúde de cada protocolo" apoio={`Protocolos de ${medico}`}>
            <BarrasPorGrupo grupos={agruparPorProtocolo(fichas)} situacoes={situacoes} onAbrir={onAbrir} />
          </Quadro>
        ) : (
          <Quadro titulo="Situação por médico" apoio="Quantos pacientes cada um tem, e como estão">
            <BarrasPorGrupo grupos={porMedico(fichas)} situacoes={situacoes} onAbrir={onAbrir} />
          </Quadro>
        )}
      </div>
    </div>
  )
}
