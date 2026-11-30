'use client'

import { DEV_USER } from '@/shared/auth/dev-user'
import { Button, GoogleIcon } from '@cbrl/design'
import { safeNext } from '@cbrl/next'
import { useGoogleSignIn } from '@cbrl/supabase/react'
import { toast } from 'sonner'

export type OAuthSignInButtonsProps = {
  next: string
  googleLabel?: string
  pendingLabel?: string
}

function notifyFailure(): void {
  toast.error('Não foi possível entrar. Tente novamente.')
}

async function devSignIn(next: string): Promise<boolean> {
  const res = await fetch('/api/e2e-signin', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: DEV_USER.email, password: DEV_USER.password }),
  })
  if (!res.ok) return false
  window.location.assign(next)
  return true
}

export function OAuthSignInButtons({
  next,
  googleLabel = 'Continuar com Google',
  pendingLabel = 'Conectando…',
}: OAuthSignInButtonsProps) {
  const target = safeNext(next, '/dashboard')
  const { signIn, pending } = useGoogleSignIn({ next: target, onError: notifyFailure })

  async function onClick(): Promise<void> {
    if (process.env.NODE_ENV === 'development' && (await devSignIn(target))) return
    await signIn()
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        className="h-11"
        onClick={() => void onClick()}
        disabled={pending}
      >
        <GoogleIcon />
        {pending ? pendingLabel : googleLabel}
      </Button>
    </div>
  )
}
