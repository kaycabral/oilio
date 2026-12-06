'use client'

import { OAuthSignInButtons } from '@/components/oauth-sign-in-buttons'
import { AuthPanel } from '@cbrl/design'
import { useSearchParams } from 'next/navigation'

export function LoginForm() {
  const params = useSearchParams()
  const next = params.get('next') ?? '/dashboard'

  return (
    <AuthPanel
      title="Entre na sua conta"
      description="Sua agenda, assinaturas e caixa num lugar só."
      descriptionWide="Agenda, assinatura e comissão trabalham juntas num só lugar. Entre para continuar de onde parou."
    >
      <OAuthSignInButtons next={next} />
    </AuthPanel>
  )
}
