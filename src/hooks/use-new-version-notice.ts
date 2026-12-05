'use client'

import { appVersion, isNewerBuild } from '@/shared/app-version'
import { useEffect } from 'react'
import { toast } from 'sonner'

const CHECK_EVERY_MS = 5 * 60_000
const TOAST_ID = 'new-version'

const INTERACTIVE_TOAST =
  '[--normal-bg:var(--interactive)] [--normal-border:var(--interactive)] [--normal-text:var(--interactive-foreground)]'

async function servedVersion(): Promise<unknown> {
  try {
    const res = await fetch('/api/version', { cache: 'no-store' })
    if (!res.ok) return null
    const body: unknown = await res.json()
    return typeof body === 'object' && body !== null && 'version' in body ? body.version : null
  } catch {
    return null
  }
}

function reload(): void {
  toast.dismiss(TOAST_ID)
  window.location.reload()
}

/** @remarks Checks for a newer deploy on focus, on a bfcache restore and every few minutes. The blue toast can always be swiped away (it comes back on a later check, never sooner than the interval), so it never blocks the screen. */
export function useNewVersionNotice(): void {
  useEffect(() => {
    const running = appVersion()
    if (!running) return
    let showing = false
    let quietUntil = 0

    const check = async () => {
      if (showing || Date.now() < quietUntil || document.visibilityState !== 'visible') return
      if (!isNewerBuild(running, await servedVersion())) return
      showing = true
      toast('Nova versão do Oilio disponível', {
        id: TOAST_ID,
        description: 'Atualize para usar as últimas melhorias.',
        duration: Infinity,
        className: INTERACTIVE_TOAST,
        action: { label: 'Atualizar', onClick: reload },
        onDismiss: () => {
          showing = false
          quietUntil = Date.now() + CHECK_EVERY_MS
        },
      })
    }

    const onVisible = () => void check()
    const id = window.setInterval(onVisible, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('pageshow', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('pageshow', onVisible)
    }
  }, [])
}
