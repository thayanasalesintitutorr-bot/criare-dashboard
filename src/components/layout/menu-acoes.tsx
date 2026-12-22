'use client'

// Leva os botões do cabeçalho (tema, atualizar, sino, conta...) para a barra do
// menu no topo. Abaixo de tablet-h essa barra não existe (o menu fica embaixo),
// então eles continuam no cabeçalho.

import { useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export const ID_ACOES_DO_MENU = 'menu-acoes'
const CONSULTA = '(min-width: 1024px)'

function assinar(avisar: () => void) {
  const media = window.matchMedia(CONSULTA)
  media.addEventListener('change', avisar)
  return () => media.removeEventListener('change', avisar)
}

export function useAlvoDoMenu() {
  // O React relê o valor depois de montar a tela, então o espaço da barra é
  // encontrado mesmo quando ela é criada junto com o cabeçalho.
  return useSyncExternalStore(
    assinar,
    () => (window.matchMedia(CONSULTA).matches ? document.getElementById(ID_ACOES_DO_MENU) : null),
    () => null
  )
}

export function LevarAoMenu({ alvo, children }: { alvo: HTMLElement | null; children: ReactNode }) {
  return alvo ? createPortal(children, alvo) : <>{children}</>
}
