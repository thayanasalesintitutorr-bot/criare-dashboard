'use client'

import {
  LayoutDashboard,
  Megaphone,
  Filter,
  DollarSign,
  ClipboardList,
} from 'lucide-react'
import Link from 'next/link'
import { ID_ACOES_DO_MENU } from './menu-acoes'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { useSessionRole } from '@/store/use-session-role'

const items = [
  {
    href: '/dashboard',
    label: 'Visão Geral',
    icon: LayoutDashboard,
  },
  {
    href: '/funil',
    label: 'Consultas',
    icon: Filter,
  },
  {
  href: '/marketing',
  label: 'Marketing',
  icon: Megaphone,
},
  {
    href: '/vendas',
    label: 'Vendas',
    icon: DollarSign,
  },
  {
    href: '/conversas',
    label: 'Protocolos',
    icon: ClipboardList,
  },
]

function useItensVisiveis() {
  const pathname = usePathname()
  const { role, fetchRole } = useSessionRole()

  useEffect(() => {
    fetchRole()
  }, [fetchRole])

  const itensVisiveis = items.filter((item) => {
    if (role === 'marketing') {
      return item.href === '/marketing'
    }

    return true
  })

  return { pathname, itensVisiveis }
}

// A partir de tablet-h (1024px, tablet deitado) a navegação é uma barra no
// topo, com a pílula do item ativo deslizando entre as páginas. Abaixo disso
// (celular e tablet em pé) continua a barra inferior fixa de sempre.
export function Sidebar() {
  const { pathname, itensVisiveis } = useItensVisiveis()

  return (
    <nav className="sticky top-0 z-40 hidden items-center gap-1 border-b border-[var(--border)] bg-[var(--sidebar)] px-5 py-2.5 tablet-h:flex laptop:px-8">
      <span className="mr-5 text-xl font-bold tracking-[-0.03em] text-[var(--accent)]">Criare</span>

      {itensVisiveis.map((item) => {
        const ativo = pathname === item.href
        const Icon = item.icon

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={ativo ? 'page' : undefined}
            className={`relative flex items-center whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition-colors duration-200 ${
              ativo
                ? 'text-white'
                : 'text-[var(--muted-foreground)] hover:bg-[var(--sidebar-active)] hover:text-[var(--foreground)]'
            }`}
          >
            {ativo && (
              <motion.span
                layoutId="menu-ativo"
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                className="absolute inset-0 rounded-full bg-[var(--accent)]"
              />
            )}
            <span className="relative flex items-center gap-2">
              <Icon size={17} strokeWidth={2.2} className="hidden min-[1280px]:block" />
              {item.label}
            </span>
          </Link>
        )
      })}

      {/* Os botões do cabeçalho são levados para cá (ver menu-acoes.tsx) */}
      <div id={ID_ACOES_DO_MENU} className="ml-auto flex items-center gap-3" />
    </nav>
  )
}

export function MobileBottomNav() {
  const { pathname, itensVisiveis } = useItensVisiveis()

  return (
    <nav
      className="
        fixed
        inset-x-0
        bottom-0
        z-50
        flex
        h-16
        items-center
        justify-around
        border-t
        border-[var(--border)]
        bg-[var(--sidebar)]
        px-1
        pb-[env(safe-area-inset-bottom)]
        tablet-h:hidden
      "
    >
      {itensVisiveis.map((item) => {
        const active = pathname === item.href
        const Icon = item.icon

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-semibold transition-colors duration-200 ${
              active ? 'text-[var(--accent)]' : 'text-[var(--muted-foreground)]'
            }`}
          >
            <Icon size={19} className="shrink-0" />
            <span className="max-w-full truncate px-1">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
