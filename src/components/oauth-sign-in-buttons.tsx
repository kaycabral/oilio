'use client'

import { EmailOtpSignIn } from '@/components/email-otp-sign-in'
import { PRIVACY_PATH, TERMS_PATH } from '@/components/legal/paths'
import { DEV_USER } from '@/shared/auth/dev-user'
import { Card, CardContent, Divider, GoogleIcon, SocialButton } from '@cbrl/design'
import { safeNext } from '@cbrl/next'
import { useGoogleSignIn } from '@cbrl/supabase/react'
import Link from 'next/link'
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
  window.location.replace(next)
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

  const providers = (
    <>
      <SocialButton
        type="button"
        icon={<GoogleIcon />}
        onClick={() => void onClick()}
        disabled={pending}
      >
        {pending ? pendingLabel : googleLabel}
      </SocialButton>
      <Divider>ou</Divider>
    </>
  )

  return (
    <Card className="rounded-3xl">
      <CardContent className="flex flex-col gap-4">
        <EmailOtpSignIn next={target} leading={providers} />
        <p className="text-muted-foreground text-caption text-center">
          Ao continuar, você concorda com os{' '}
          <Link href={TERMS_PATH} className="text-foreground underline underline-offset-4">
            Termos de Uso
          </Link>{' '}
          e a{' '}
          <Link href={PRIVACY_PATH} className="text-foreground underline underline-offset-4">
            Política de Privacidade
          </Link>{' '}
          do Oilio.
        </p>
      </CardContent>
    </Card>
  )
}
