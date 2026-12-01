import { offboardMemberInOrg } from '@/features/team/adapters/offboard-member'
import { deleteAuthUser } from '@/shared/auth/admin'
import { getUserMemberships, listActiveOrgMemberships } from '@/shared/org/membership'
import { planAccountDeletion } from '@/shared/privacy/account-deletion-plan'
import { anonymizeAccount } from '@/shared/privacy/anonymize-account'
import { emitPiiEvent } from '@/shared/privacy/pii-events'
import 'server-only'

export type DeleteAccountOutcome =
  { ok: true; cancelledActiveSubscription: boolean } | { ok: false; error: string }

export async function deleteAccount(subject: {
  uid: string
  authUserId: string
}): Promise<DeleteAccountOutcome> {
  const memberships = await getUserMemberships(subject.uid)
  const ownedOrgIds = memberships.filter((m) => m.role === 'owner').map((m) => m.orgId)
  const activeMembersByOrg = new Map(
    await Promise.all(
      ownedOrgIds.map(async (orgId) => [orgId, await listActiveOrgMemberships(orgId)] as const),
    ),
  )
  const plan = planAccountDeletion(subject.uid, memberships, activeMembersByOrg)
  if (!plan.ok) return { ok: false, error: plan.error }

  for (const orgId of plan.leaveOrgIds) {
    const left = await offboardMemberInOrg(orgId, subject.uid, subject.uid)
    if (!left.ok) return { ok: false, error: left.error }
  }

  await emitPiiEvent('pii_erasure_requested', {
    orgId: null,
    subjectRef: subject.uid,
    scope: 'account',
    requestedBy: subject.uid,
  })
  const result = await anonymizeAccount(subject.uid)
  await deleteAuthUser(subject.authUserId)
  return { ok: true, cancelledActiveSubscription: result.hadActiveSubscription }
}
