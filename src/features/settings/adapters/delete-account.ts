import { offboardMemberInOrg } from '@/features/team/adapters/offboard-member'
import { deleteAuthUser } from '@/shared/auth/admin'
import { stopOrgSubscriptions } from '@/shared/billing/stripe-sync'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { getUserMemberships, listActiveOrgMemberships } from '@/shared/org/membership'
import { planAccountDeletion } from '@/shared/privacy/account-deletion-plan'
import { anonymizeAccount } from '@/shared/privacy/anonymize-account'
import { logPiiAudit } from '@/shared/privacy/pii-audit'
import 'server-only'

export const ERASE_BILLING_ERROR =
  'Não foi possível encerrar a assinatura do Oilio agora. Tente de novo em instantes.'

async function eraseOwnedOrg(orgId: string, requestedBy: string): Promise<string | null> {
  if (!(await stopOrgSubscriptions(orgId))) return ERASE_BILLING_ERROR
  const db = await sessionDb()
  logPiiAudit('pii_erasure_requested', { orgId, subjectRef: orgId, scope: 'org', requestedBy })
  must(await db.rpc('erase_owned_org', { p_org_id: orgId }))
  logPiiAudit('pii_anonymized', { orgId, subjectRef: orgId, scope: 'org' })
  return null
}

export type DeleteAccountOutcome =
  { ok: true; cancelledActiveSubscription: boolean } | { ok: false; error: string }

export async function deleteAccount(subject: {
  uid: string
  authUserId: string
}): Promise<DeleteAccountOutcome> {
  const memberships = await getUserMemberships(subject.uid)
  const ownedOrgIds = memberships.filter((m) => m.accessKind === 'owner').map((m) => m.orgId)
  const activeMembersByOrg = new Map(
    await Promise.all(
      ownedOrgIds.map(async (orgId) => [orgId, await listActiveOrgMemberships(orgId)] as const),
    ),
  )
  const plan = planAccountDeletion(subject.uid, memberships, activeMembersByOrg)
  if (!plan.ok) return { ok: false, error: plan.error }

  for (const orgId of plan.eraseOrgIds) {
    const error = await eraseOwnedOrg(orgId, subject.uid)
    if (error) return { ok: false, error }
  }

  for (const orgId of plan.leaveOrgIds) {
    const left = await offboardMemberInOrg(orgId, subject.uid)
    if (!left.ok) return { ok: false, error: left.error }
  }

  logPiiAudit('pii_erasure_requested', {
    orgId: null,
    subjectRef: subject.uid,
    scope: 'account',
    requestedBy: subject.uid,
  })
  const result = await anonymizeAccount(subject.uid)
  await deleteAuthUser(subject.authUserId)
  return { ok: true, cancelledActiveSubscription: result.hadActiveSubscription }
}
