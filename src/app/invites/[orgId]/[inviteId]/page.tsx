import { CenteredScreen } from '@/components/centered-screen'
import { roleLabel } from '@/domain'
import { getInvitePreview } from '@/features/invites/adapters/invite-preview'
import { AcceptInviteForm } from '@/features/invites/ui/AcceptInviteForm'
import { getSessionUser } from '@/shared/auth/session'
import { getUserDoc } from '@/shared/org/membership'
import { emitMemberFunnelEvent } from '@/shared/product/member-funnel-events'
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
        <h1 className="mb-2 text-xl font-semibold">Link inválido</h1>
        <p className="text-muted-foreground text-sm">O link de convite está incompleto.</p>
      </CenteredScreen>
    )
  }

  const invite = await getInvitePreview(orgId, inviteId, token)
  if (invite.status === 'not_found') {
    return (
      <CenteredScreen>
        <h1 className="mb-2 text-xl font-semibold">Convite não encontrado</h1>
      </CenteredScreen>
    )
  }
  if (invite.status === 'invalid_token') {
    return (
      <CenteredScreen>
        <h1 className="mb-2 text-xl font-semibold">Token inválido</h1>
      </CenteredScreen>
    )
  }
  if (invite.status === 'used') {
    return (
      <CenteredScreen>
        <h1 className="mb-2 text-xl font-semibold">Convite já utilizado</h1>
      </CenteredScreen>
    )
  }
  if (invite.status === 'expired') {
    return (
      <CenteredScreen>
        <h1 className="mb-2 text-xl font-semibold">Convite expirado</h1>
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
        <h1 className="mb-2 text-xl font-semibold">Convite para {orgName}</h1>
        <p className="text-muted-foreground mb-4 text-sm">
          Entre com sua conta Google para aceitar o convite.
        </p>
        <a className="text-sm underline" href={`/login?next=${next}`}>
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
      <h1 className="mb-2 text-xl font-semibold">Convite para {orgName}</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        Papel proposto: <strong>{roleLabel(invite.role)}</strong>
      </p>
      <AcceptInviteForm orgId={orgId} inviteId={inviteId} token={token} />
    </CenteredScreen>
  )
}
