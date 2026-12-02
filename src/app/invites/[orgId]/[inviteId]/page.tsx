import { CenteredScreen } from '@/components/centered-screen'
import { roleLabel } from '@/domain'
import { getInvitePreview } from '@/features/invites/adapters/invite-preview'
import { AcceptInviteForm } from '@/features/invites/ui/AcceptInviteForm'
import { getSessionUser } from '@/shared/auth/session'
import { getUserDoc } from '@/shared/org/membership'
import { emitMemberFunnelEvent } from '@/shared/product/member-funnel-events'
import { Typography } from '@cbrl/design'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { Suspense } from 'react'

type Params = Promise<{ orgId: string; inviteId: string }>
type SearchParams = Promise<{ token?: string }>

export default function AcceptInvitePage(props: Parameters<typeof AcceptInvitePageContent>[0]) {
  return (
    <Suspense fallback={null}>
      <AcceptInvitePageContent {...props} />
    </Suspense>
  )
}

async function AcceptInvitePageContent({
  params,
  searchParams,
}: {
  params: Params
  searchParams: SearchParams
}) {
  await connection()
  if (!isSupabaseConfigured()) redirect('/')

  const { orgId, inviteId } = await params
  const { token } = await searchParams

  if (!token) {
    return (
      <CenteredScreen>
        <Typography variant="title" as="h1" className="mb-2">
          Link inválido
        </Typography>
        <p className="text-muted-foreground text-ui">O link de convite está incompleto.</p>
      </CenteredScreen>
    )
  }

  const invite = await getInvitePreview(orgId, inviteId, token)
  if (invite.status === 'not_found') {
    return (
      <CenteredScreen>
        <Typography variant="title" as="h1" className="mb-2">
          Convite não encontrado
        </Typography>
      </CenteredScreen>
    )
  }
  if (invite.status === 'invalid_token') {
    return (
      <CenteredScreen>
        <Typography variant="title" as="h1" className="mb-2">
          Token inválido
        </Typography>
      </CenteredScreen>
    )
  }
  if (invite.status === 'used') {
    return (
      <CenteredScreen>
        <Typography variant="title" as="h1" className="mb-2">
          Convite já utilizado
        </Typography>
      </CenteredScreen>
    )
  }
  if (invite.status === 'expired') {
    return (
      <CenteredScreen>
        <Typography variant="title" as="h1" className="mb-2">
          Convite expirado
        </Typography>
      </CenteredScreen>
    )
  }

  await emitMemberFunnelEvent({ event: 'member_invite_opened', orgId })

  const orgName = invite.orgName ?? 'esta empresa'

  const session = await getSessionUser()
  if (!session) {
    const next = encodeURIComponent(`/invites/${orgId}/${inviteId}?token=${token}`)
    return (
      <CenteredScreen>
        <Typography variant="title" as="h1" className="mb-2">
          Convite para {orgName}
        </Typography>
        <p className="text-muted-foreground text-ui mb-4">
          Entre com sua conta Google ou com um código por e-mail para aceitar o convite.
        </p>
        <a className="text-ui underline" href={`/login?next=${next}`}>
          Ir para login
        </a>
      </CenteredScreen>
    )
  }

  const user = await getUserDoc(session.uid)
  if (!user?.completionCompleted) {
    const next = encodeURIComponent(`/invites/${orgId}/${inviteId}?token=${token}`)
    redirect(`/onboarding/profile?next=${next}`)
  }

  return (
    <CenteredScreen>
      <Typography variant="title" as="h1" className="mb-2">
        Convite para {orgName}
      </Typography>
      <p className="text-muted-foreground text-ui mb-4">
        Papel proposto: <strong>{roleLabel(invite.role)}</strong>
      </p>
      <AcceptInviteForm orgId={orgId} inviteId={inviteId} token={token} />
    </CenteredScreen>
  )
}
