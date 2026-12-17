'use client'

import { motion } from 'framer-motion'
import { PartyPopper, Target } from 'lucide-react'
import { useFilters } from '@/store/use-filters'

function brl(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

function nomeDoMes(deslocamento: number) {
  const hoje = new Date()
  return new Date(hoje.getFullYear(), hoje.getMonth() + deslocamento, 1).toLocaleDateString('pt-BR', {
    month: 'long',
  })
}

const TITULOS: Record<string, () => string> = {
  hoje: () => 'Meta de hoje',
  ontem: () => 'Meta de ontem',
  semana: () => 'Meta da semana',
  'mes-atual': () => `Meta de ${nomeDoMes(0)}`,
  'mes-passado': () => `Meta de ${nomeDoMes(-1)}`,
  personalizado: () => 'Meta do período',
}

// Bloco de abertura da Visão Geral: quanto falta pra meta do período filtrado.
// Usa o mesmo faturado e a mesma meta do card Consolidado.
export function MetaDestaque({ realizado, meta }: { realizado: number; meta: number }) {
  const { periodo, viewMode } = useFilters()

  if (meta <= 0) return null

  const grande = viewMode === 'apresentacao'
  const batida = realizado >= meta
  const percent = (realizado / meta) * 100
  const encerrado = periodo === 'ontem' || periodo === 'mes-passado'
  const frase = batida
    ? realizado > meta
      ? `Meta batida, ${brl(realizado - meta)} acima`
      : 'Meta batida'
    : `${encerrado ? 'Faltaram' : 'Faltam'} ${brl(meta - realizado)} para a meta`

  return (
    <section
      className={`rounded-[28px] bg-[var(--accent)] text-white ${grande ? 'p-10' : 'px-6 py-5 @mobile-h:px-8 @mobile-h:py-6'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <p className={`flex items-center gap-2 font-semibold text-white/80 ${grande ? 'text-[26px]' : 'text-[13px]'}`}>
            {batida ? <PartyPopper size={grande ? 28 : 16} /> : <Target size={grande ? 28 : 16} />}
            {(TITULOS[periodo] ?? TITULOS.personalizado)()}
          </p>
          <p
            className={`mt-1 break-words font-bold leading-none tracking-[-0.03em] ${
              grande ? 'text-[88px]' : 'text-[32px] @mobile-h:text-[46px]'
            }`}
          >
            {brl(realizado)}
          </p>
          <p className={`mt-2 font-medium text-white/90 ${grande ? 'text-[30px]' : 'text-[14px]'}`}>
            {frase} <span className="text-white/70">· meta de {brl(meta)}</span>
          </p>
        </div>

        <p className={`font-bold leading-none tracking-[-0.04em] ${grande ? 'text-[140px]' : 'text-[52px] @mobile-h:text-[76px]'}`}>
          {batida ? Math.round(percent) : Math.min(Math.round(percent), 99)}%
        </p>
      </div>

      <div className={`mt-4 overflow-hidden rounded-full bg-[#FFFFFF]/25 ${grande ? 'h-4' : 'h-2'}`}>
        <motion.div
          className="h-full rounded-full bg-[#FFFFFF]"
          initial={{ width: 0 }}
          animate={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
        />
      </div>
    </section>
  )
}
