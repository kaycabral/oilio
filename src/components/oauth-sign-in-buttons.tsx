'use client'

import { DEV_USER } from '@/shared/auth/dev-user'
import { GoogleIcon, MicrosoftIcon, SocialButton } from '@cbrl/design'
import { safeNext } from '@cbrl/next'
import { useGoogleSignIn, useMicrosoftSignIn } from '@cbrl/supabase/react'
import { toast } from 'sonner'

export type OAuthSignInButtonsProps = {
  next: string
  googleLabel?: string
  microsoftLabel?: string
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
  microsoftLabel = 'Continuar com Microsoft',
  pendingLabel = 'Conectando…',
}: OAuthSignInButtonsProps) {
  const target = safeNext(next, '/dashboard')
  const google = useGoogleSignIn({ next: target, onError: notifyFailure })
  const microsoft = useMicrosoftSignIn({ next: target, onError: notifyFailure })
  const pending = google.pending || microsoft.pending

  async function start(signIn: () => Promise<void>): Promise<void> {
    if (process.env.NODE_ENV === 'development' && (await devSignIn(target))) return
    await signIn()
  }

  return (
    <div className="flex flex-col gap-3">
      <SocialButton
        type="button"
        icon={<GoogleIcon />}
        onClick={() => void start(google.signIn)}
        disabled={pending}
      >
        {google.pending ? pendingLabel : googleLabel}
      </SocialButton>
      <SocialButton
        type="button"
        icon={<MicrosoftIcon />}
        onClick={() => void start(microsoft.signIn)}
        disabled={pending}
      >
        {microsoft.pending ? pendingLabel : microsoftLabel}
      </SocialButton>
    </div>
  )
}
