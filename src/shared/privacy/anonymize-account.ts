import { buildUserAnonymizationScrub } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { must } from '@/shared/db/query'
import { getUserById, patchUser } from '@/shared/db/users'
import { listLinkedOrgIds } from '@/shared/identity/org-links'
import { deleteInvitePii } from '@/shared/org/invite-read'
import { deleteMemberOperationPii } from '@/shared/org/member-operation-read'
import { eraseCustomerCascadeInOrg } from '@/shared/privacy/erase-customer-cascade'
import { logPiiAudit } from '@/shared/privacy/pii-audit'
import 'server-only'

export function anonymizationColumnPatch(now: string): TablesUpdate<'users'> {
  const scrub = buildUserAnonymizationScrub(now)
  return {
    display_name: scrub.displayName,
    mobile: scrub.mobile,
    email: scrub.email,
    birth_date: scrub.birthDate,
    tax_identity: scrub.taxIdentity,
    address: null,
    bio: scrub.bio,
    specialties: scrub.specialties,
    avatar_url: scrub.avatarUrl,
    anonymized_at: scrub.anonymizedAt,
  }
}

export type AnonymizeAccountResult = {
  scrubbedAccount: boolean
  scrubbedPiiDocs: number
  hadActiveSubscription: boolean
}

/**
 * @remarks LGPD erasure of the session user's account: cancels what is still
 * running in each of their orgs, nulls the PII they left in org rows and
 * anonymizes the `users` row in place (PII columns null + `anonymized_at`).
 */
export async function anonymizeAccount(userId: string): Promise<AnonymizeAccountResult> {
  if (!userId) return { scrubbedAccount: false, scrubbedPiiDocs: 0, hadActiveSubscription: false }

  const now = new Date().toISOString()

  const orgIds = await enumerateSubjectOrgs(userId)

  let hadActiveSubscription = false
  for (const orgId of orgIds) {
    const cascade = await eraseCustomerCascadeInOrg(orgId, userId)
    if (cascade.hadActiveSubscription) hadActiveSubscription = true
  }

  const scrubbedPiiDocs = await scrubOrgPii(orgIds, userId)

  const scrubbed = await patchUser(userId, anonymizationColumnPatch(now), now)
  if (!scrubbed) {
    return { scrubbedAccount: false, scrubbedPiiDocs, hadActiveSubscription }
  }

  logPiiAudit('pii_anonymized', {
    orgId: null,
    subjectRef: userId,
    scope: 'account',
  })

  return { scrubbedAccount: true, scrubbedPiiDocs, hadActiveSubscription }
}

async function enumerateSubjectOrgs(userId: string): Promise<string[]> {
  const orgIds = new Set(await listLinkedOrgIds(userId))

  const db = await sessionDb()
  const memberships = must(await db.from('memberships').select('org_id').eq('user_id', userId))
  for (const m of memberships) orgIds.add(m.org_id)

  const user = await getUserById(userId)
  if (user?.currentOrgId) orgIds.add(user.currentOrgId)

  return [...orgIds]
}

async function scrubOrgPii(orgIds: string[], userId: string): Promise<number> {
  const db = await sessionDb()
  let deleted = 0
  for (const orgId of orgIds) {
    const memberOperations = must(
      await db.from('member_operations').select('id').eq('org_id', orgId).eq('user_id', userId),
    )
    for (const { id } of memberOperations) {
      await deleteMemberOperationPii(orgId, id)
      deleted += 1
    }

    const invites = must(
      await db.from('invites').select('id').eq('org_id', orgId).eq('accepted_by_uid', userId),
    )
    for (const { id } of invites) {
      await deleteInvitePii(orgId, id)
      deleted += 1
    }
  }
  return deleted
}
