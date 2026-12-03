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

/** @remarks Checks for a newer deploy on focus and every few minutes; when one is live, keeps a blue toast up until the user reloads. */
export function useNewVersionNotice(): void {
  useEffect(() => {
    const running = appVersion()
    if (!running) return
    let notified = false

    const check = async () => {
      if (notified || document.visibilityState !== 'visible') return
      if (!isNewerBuild(running, await servedVersion())) return
      notified = true
      toast('Nova versão do Oilio disponível', {
        id: TOAST_ID,
        description: 'Atualize para usar as últimas melhorias.',
        duration: Infinity,
        dismissible: false,
        className: INTERACTIVE_TOAST,
        action: { label: 'Atualizar', onClick: () => window.location.reload() },
      })
    }

    const onVisible = () => void check()
    const id = window.setInterval(onVisible, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])
}
