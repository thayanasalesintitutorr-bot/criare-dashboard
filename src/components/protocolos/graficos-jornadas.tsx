'use client'

// Gráficos da visão geral de protocolos. Só desenham o que recebem: a conta de
// situação e progresso de cada paciente é feita em lib/jornada.

import { useEffect, useState, type ReactNode } from 'react'
import { animate, motion } from 'framer-motion'
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { LucideIcon } from 'lucide-react'
import type { ResumoJornada, SecaoJornada, Situacao } from '@/lib/jornada'

export type SituacaoInfo = { id: Situacao; rotulo: string; explica: string; cor: string; icone: LucideIcon }
type Dado = { medico: string | null; secoes: SecaoJornada[]; resumo: ResumoJornada }

// "Sem jornada" é ausência de dado, então fica em cinza claro
const corNoGrafico = (s: SituacaoInfo) =>
  s.id === 'sem_jornada' ? 'color-mix(in srgb, var(--muted-foreground) 35%, transparent)' : s.cor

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

  return (
    <>
      <Legenda itens={[...SERIES]} />
      <div className="h-[230px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={meses} margin={{ top: 16, right: 10, left: 0, bottom: 0 }}>
            <defs>
              {SERIES.map((s) => (
                <linearGradient key={s.id} id={`onda-${s.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" style={{ stopColor: s.cor, stopOpacity: 0.38 }} />
                  <stop offset="100%" style={{ stopColor: s.cor, stopOpacity: 0 }} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="nome" tickLine={false} axisLine={false} tick={{ fontSize: 11, fontWeight: 700, fill: 'var(--muted-foreground)' }} />
            <YAxis width={30} allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fontWeight: 700, fill: 'var(--muted-foreground)' }} />
            <Tooltip
              cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
              contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 12, fontWeight: 700 }}
              labelStyle={{ color: 'var(--foreground)' }}
              itemStyle={{ color: 'var(--foreground)' }}
            />
            <ReferenceLine
              x={meses[5].nome}
              stroke="var(--muted-foreground)"
              strokeDasharray="6 4"
              label={{ value: 'hoje', position: 'top', fontSize: 10, fontWeight: 800, fill: 'var(--muted-foreground)' }}
            />
            {SERIES.map((s) => (
              <Area
                key={s.id}
                type="monotone"
                dataKey={s.id}
                name={s.rotulo}
                stroke={s.cor}
                strokeWidth={2.5}
                fill={`url(#onda-${s.id})`}
                dot={{ r: 4, fill: s.cor, stroke: 'var(--card)', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: s.cor, stroke: 'var(--card)', strokeWidth: 2 }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

const FAIXAS = [
  { rotulo: 'Não começou', cabe: (p: number) => p === 0 },
  { rotulo: 'Até 25%', cabe: (p: number) => p > 0 && p <= 25 },
  { rotulo: 'Até 50%', cabe: (p: number) => p > 25 && p <= 50 },
  { rotulo: 'Até 75%', cabe: (p: number) => p > 50 && p <= 75 },
  { rotulo: 'Quase lá', cabe: (p: number) => p > 75 && p < 100 },
  { rotulo: 'Completo', cabe: (p: number) => p === 100 },
]

function Progresso({ fichas }: { fichas: Dado[] }) {
  const percentuais = fichas
    .filter((f) => f.resumo.total > 0 && f.resumo.situacao !== 'cancelada')
    .map((f) => (f.resumo.feitos / f.resumo.total) * 100)
  const colunas = FAIXAS.map((f) => ({ rotulo: f.rotulo, qtd: percentuais.filter(f.cabe).length }))
  const maior = Math.max(1, ...colunas.map((c) => c.qtd))

  return (
    <div className="flex h-[190px] items-end gap-2 border-b border-[color:var(--border)]">
      {colunas.map((c, i) => (
        <div key={c.rotulo} title={`${c.rotulo}: ${c.qtd} paciente(s)`} className="group flex h-full flex-1 flex-col items-center justify-end">
          <span className="mb-1 text-[14px] font-black text-[var(--foreground)]">{c.qtd}</span>
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: `${(c.qtd / maior) * 68}%` }}
            transition={{ delay: i * 0.07, duration: 0.6, ease: 'easeOut' }}
            className="w-6 rounded-t bg-gradient-to-t from-[#6D4AD0] to-[#A585F5] transition-[filter] group-hover:brightness-110"
          />
          <span className="h-8 pt-1.5 text-center text-[10px] font-bold leading-tight text-[var(--muted-foreground)]">{c.rotulo}</span>
        </div>
      ))}
    </div>
  )
}

function PorMedico({ fichas, situacoes }: { fichas: Dado[]; situacoes: SituacaoInfo[] }) {
  const grupos = new Map<string, Dado[]>()
  for (const f of fichas) {
    if (f.resumo.situacao === 'cancelada') continue
    const nome = f.medico || 'Sem médico'
    grupos.set(nome, [...(grupos.get(nome) ?? []), f])
  }
  const linhas = [...grupos].sort((a, b) => b[1].length - a[1].length).slice(0, 5)
  const maior = Math.max(1, ...linhas.map(([, l]) => l.length))

  return (
    <>
      <Legenda itens={situacoes.map((s) => ({ rotulo: s.rotulo, cor: corNoGrafico(s) }))} />
      <div className="space-y-3">
        {linhas.map(([nome, lista]) => (
          <div key={nome}>
            <div className="mb-1 flex justify-between gap-2 text-[11px] font-black text-[var(--foreground)]">
              <span className="truncate">{nome}</span>
              <span>{lista.length}</span>
            </div>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${(lista.length / maior) * 100}%` }}
              transition={{ duration: 0.7, ease: 'easeOut' }}
              className="flex h-4 gap-0.5 overflow-hidden rounded-r"
            >
              {situacoes.map((s) => {
                const qtd = lista.filter((f) => f.resumo.situacao === s.id).length
                return qtd ? (
                  <div key={s.id} title={`${s.rotulo}: ${qtd}`} style={{ flexGrow: qtd, backgroundColor: corNoGrafico(s) }} className="hover:brightness-110" />
                ) : null
              })}
            </motion.div>
          </div>
        ))}
      </div>
    </>
  )
}

export function GraficosJornadas({
  fichas,
  situacoes,
  hoje,
  filtro,
  onFiltro,
}: {
  fichas: Dado[]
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
        <Quadro titulo="Ritmo de atendimentos" apoio="Por mês, segundo as jornadas registradas" className="@4xl:col-span-3">
          <LinhaDoTempo fichas={fichas} hoje={hoje} />
        </Quadro>
      </div>

      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
        <Quadro titulo="Quanto do protocolo já foi feito" apoio="Pacientes com jornada, por etapa cumprida">
          <Progresso fichas={fichas} />
        </Quadro>
        <Quadro titulo="Situação por médico" apoio="Quantos pacientes cada um tem, e como estão">
          <PorMedico fichas={fichas} situacoes={situacoes} />
        </Quadro>
      </div>
    </div>
  )
}
