'use client'

// Barra única do topo de Protocolos: abas à esquerda e, à direita, o que a aba
// aberta precisar (filtro de médico ou botões de cadastro).

import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { ChartPie, SquareKanban } from 'lucide-react'

export type AbaProtocolos = 'jornadas' | 'quadro'

const ABAS = [
  { id: 'jornadas', rotulo: 'Visão geral', icone: ChartPie },
  { id: 'quadro', rotulo: 'Quadro e cadastro', icone: SquareKanban },
] as const

export function BarraProtocolos({
  aba,
  onAba,
  children,
}: {
  aba: AbaProtocolos
  onAba: (aba: AbaProtocolos) => void
  children?: ReactNode
}) {
  return (
    // Sobe um pouco no computador, onde o cabeçalho não tem mais nada acima
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[color:var(--border)] tablet-h:-mt-4">
      <nav className="flex gap-6">
        {ABAS.map(({ id, rotulo, icone: Icone }) => (
          <button
            key={id}
            onClick={() => onAba(id)}
            aria-current={aba === id ? 'page' : undefined}
            className={`relative flex items-center gap-2 py-3 text-[13px] font-black transition-colors ${
              aba === id ? 'text-[var(--accent)]' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <Icone size={16} strokeWidth={2.3} />
            {rotulo}
            {aba === id && (
              <motion.span
                layoutId="aba-protocolos"
                className="absolute inset-x-0 -bottom-px h-[3px] rounded-t-full bg-[var(--accent)]"
              />
            )}
          </button>
        ))}
      </nav>

      {children && <div className="flex flex-wrap items-center gap-3 pb-2">{children}</div>}
    </div>
  )
}
