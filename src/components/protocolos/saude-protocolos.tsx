'use client'

// Saúde por protocolo: um cartão para cada protocolo (o produto vendido no
// Kommo) e a gaveta com os pacientes de um grupo.

import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { ChevronRight, X } from 'lucide-react'
import type { ResumoJornada, Situacao } from '@/lib/jornada'
import type { SituacaoInfo } from './graficos-jornadas'

type Paciente = { chave: string; medico: string | null; produtos: string[]; ehPrevia: boolean; resumo: ResumoJornada }

// "Sem jornada" é ausência de dado, então fica em cinza claro
export const corNoGrafico = (s: SituacaoInfo) =>
  s.id === 'sem_jornada' ? 'color-mix(in srgb, var(--muted-foreground) 35%, transparent)' : s.cor

export const SEM_PROTOCOLO = 'Sem protocolo informado'

// Quem comprou dois protocolos conta nos dois
export function agruparPorProtocolo<T extends Paciente>(pacientes: T[]): [string, T[]][] {
  const grupos = new Map<string, T[]>()
  for (const p of pacientes) {
    if (p.resumo.situacao === 'cancelada') continue
    for (const nome of p.produtos.length ? p.produtos : [SEM_PROTOCOLO]) {
      grupos.set(nome, [...(grupos.get(nome) ?? []), p])
    }
  }
  const qtd = (lista: T[], s: Situacao) => lista.filter((p) => p.resumo.situacao === s).length
  return [...grupos].sort(
    ([, a], [, b]) => qtd(b, 'atrasado') - qtd(a, 'atrasado') || qtd(b, 'falta_agendar') - qtd(a, 'falta_agendar') || b.length - a.length
  )
}

function Argola({ percentual }: { percentual: number | null }) {
  const volta = 2 * Math.PI * 22
  return (
    <div className="relative h-14 w-14 shrink-0" title="Quanto do protocolo já foi cumprido">
      <svg viewBox="0 0 56 56" className="h-full w-full -rotate-90">
        <circle cx={28} cy={28} r={22} fill="none" strokeWidth={6} style={{ stroke: 'var(--border)' }} />
        {percentual !== null && percentual > 0 && (
          <motion.circle
            cx={28}
            cy={28}
            r={22}
            fill="none"
            strokeWidth={6}
            strokeLinecap="round"
            style={{ stroke: 'var(--accent)' }}
            initial={{ strokeDasharray: `0 ${volta}` }}
            animate={{ strokeDasharray: `${(percentual / 100) * volta} ${volta}` }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-black text-[var(--foreground)]">
        {percentual === null ? '—' : `${percentual}%`}
      </span>
    </div>
  )
}

export function CartoesProtocolo<T extends Paciente>({
  grupos,
  situacoes,
  filtro,
  onAbrir,
}: {
  grupos: [string, T[]][]
  situacoes: SituacaoInfo[]
  filtro: Situacao | ''
  onAbrir: (nome: string, lista: T[]) => void
}) {
  const visiveis = filtro ? grupos.filter(([, l]) => l.some((p) => p.resumo.situacao === filtro)) : grupos

  if (!visiveis.length) {
    return <p className="py-10 text-center text-xs font-semibold text-[var(--muted-foreground)]">Nenhum protocolo neste filtro.</p>
  }

  return (
    <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
      {visiveis.map(([nome, lista], i) => {
        const total = lista.reduce((s, p) => s + p.resumo.total, 0)
        const feitos = lista.reduce((s, p) => s + p.resumo.feitos, 0)
        const medicos = [...new Set(lista.map((p) => p.medico).filter(Boolean))].join(' · ')
        const previas = lista.filter((p) => p.ehPrevia).length
        const contagem = situacoes.map((s) => ({ ...s, qtd: lista.filter((p) => p.resumo.situacao === s.id).length }))
        // Atraso e "falta agendar" aparecem sempre, mesmo zerados: é o que se cobra
        const selos = contagem.filter((c) => c.qtd > 0 || c.id === 'atrasado' || c.id === 'falta_agendar')

        return (
          <motion.button
            key={nome}
            onClick={() => onAbrir(nome, filtro ? lista.filter((p) => p.resumo.situacao === filtro) : lista)}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i, 8) * 0.05, duration: 0.35 }}
            whileHover={{ y: -3 }}
            className="group flex min-w-0 flex-col gap-4 rounded-[24px] border border-[color:var(--border)] bg-[var(--card)] p-5 text-left hover:border-[var(--accent)]"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-black leading-snug text-[var(--foreground)]">{nome}</p>
                <p className="mt-0.5 truncate text-[10px] font-bold text-[var(--muted-foreground)]">{medicos || 'Sem médico'}</p>
                <p className="mt-2 text-[30px] font-black leading-none tracking-[-0.03em] text-[var(--foreground)]">
                  {lista.length}
                  <span className="ml-1.5 text-[11px] font-bold tracking-normal text-[var(--muted-foreground)]">
                    paciente{lista.length === 1 ? '' : 's'}
                  </span>
                </p>
              </div>
              <Argola percentual={total ? Math.round((feitos / total) * 100) : null} />
            </div>

            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              {contagem.map((c) =>
                c.qtd ? <div key={c.id} title={`${c.rotulo}: ${c.qtd}`} style={{ flexGrow: c.qtd, backgroundColor: corNoGrafico(c) }} /> : null
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {selos.map((c) => (
                <span
                  key={c.id}
                  className="rounded-lg px-2 py-1 text-[10px] font-black"
                  style={
                    c.qtd
                      ? { color: c.cor, backgroundColor: `color-mix(in srgb, ${c.cor} 13%, transparent)` }
                      : { color: 'var(--muted-foreground)', opacity: 0.6 }
                  }
                >
                  {c.qtd} {c.rotulo.toLowerCase()}
                </span>
              ))}
              {previas > 0 && (
                <span className="rounded-lg border border-dashed border-[var(--accent)] px-2 py-1 text-[10px] font-black text-[var(--accent)]">
                  {previas} prévia{previas === 1 ? '' : 's'} da agenda
                </span>
              )}
              <ChevronRight size={16} className="ml-auto text-[var(--muted-foreground)] transition group-hover:translate-x-1 group-hover:text-[var(--accent)]" />
            </div>
          </motion.button>
        )
      })}
    </div>
  )
}

export function Gaveta({ titulo, total, onClose, children }: { titulo: string; total: number; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-[45] flex justify-end bg-black/50" onClick={onClose}>
      <motion.aside
        initial={{ x: 60, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-md overflow-y-auto border-l border-[color:var(--border)] bg-[var(--card)] p-5"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-black text-[var(--foreground)]">{titulo}</h2>
            <p className="text-[11px] font-bold text-[var(--muted-foreground)]">
              {total} paciente{total === 1 ? '' : 's'}
            </p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="text-[var(--muted-foreground)]">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3">{children}</div>
      </motion.aside>
    </div>
  )
}
