'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Check, XCircle } from 'lucide-react'

const AVISO_COPIA_MS = 2800

export type AvisoCopia = {
  id: number
  ok: boolean
  titulo: string
  detalhe: string
  texto: string
}

// Copia pro clipboard; se o navegador bloquear a API moderna (ex: página sem
// HTTPS), cai no método antigo com um textarea temporário.
export async function copiarTexto(texto: string) {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    try {
      const campo = document.createElement('textarea')
      campo.value = texto
      campo.setAttribute('readonly', '')
      campo.style.position = 'fixed'
      campo.style.opacity = '0'
      document.body.appendChild(campo)
      campo.select()
      const copiou = document.execCommand('copy')
      document.body.removeChild(campo)
      return copiou
    } catch {
      return false
    }
  }
}

// Copia o texto e mostra o aviso animado no rodapé. Use junto com
// <AvisoCopiaToast aviso={aviso} /> na tela.
export function useCopiarComAviso() {
  const [aviso, setAviso] = useState<AvisoCopia | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const contador = useRef(0)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  async function copiar({ texto, titulo, detalhe }: { texto: string; titulo: string; detalhe: string }) {
    const ok = await copiarTexto(texto)

    if (timer.current) clearTimeout(timer.current)

    contador.current += 1
    setAviso({ id: contador.current, ok, titulo, detalhe, texto })

    timer.current = setTimeout(() => setAviso(null), AVISO_COPIA_MS)

    return ok
  }

  return { aviso, copiar }
}

// Aviso que sobe do rodapé quando algo é copiado. Vai pro <body> via portal
// porque os cards têm backdrop-filter, que prende elementos "fixed" dentro deles.
export function AvisoCopiaToast({ aviso }: { aviso: AvisoCopia | null }) {
  const montado = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )

  if (!montado) return null

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4">
      <AnimatePresence>
        {aviso && (
          <motion.div
            key={aviso.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 28, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="relative w-full max-w-sm overflow-hidden rounded-[16px] border border-[color:var(--border)] bg-[var(--card)] shadow-[var(--card-shadow)]"
          >
            <div className="flex items-center gap-3 px-4 py-3">
              <motion.div
                initial={{ scale: 0.4, rotate: -25 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 500, damping: 16, delay: 0.08 }}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  aviso.ok
                    ? 'bg-[var(--success)]/15 text-[var(--success)]'
                    : 'bg-[var(--danger)]/15 text-[var(--danger)]'
                }`}
              >
                {aviso.ok ? <Check size={18} strokeWidth={3} /> : <XCircle size={18} />}
              </motion.div>

              <div className="min-w-0">
                <div className="text-sm font-black text-[var(--foreground)]">
                  {aviso.ok ? aviso.titulo : 'Não consegui copiar'}
                </div>
                <div className="truncate text-xs font-bold text-[var(--muted-foreground)]">
                  {aviso.ok ? aviso.detalhe : 'Selecione o texto e copie manualmente'}
                </div>
                <div className="truncate text-[11px] font-semibold text-[var(--accent)]">
                  {aviso.texto}
                </div>
              </div>
            </div>

            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: AVISO_COPIA_MS / 1000, ease: 'linear' }}
              style={{ transformOrigin: 'left' }}
              className={`h-[3px] w-full ${aviso.ok ? 'bg-[var(--success)]' : 'bg-[var(--danger)]'}`}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body
  )
}
