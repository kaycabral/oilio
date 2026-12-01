import { sessionDb } from '@/shared/db/client'
import { getPublicOrgNamesByIds } from '@/shared/db/public-org'
import { must } from '@/shared/db/query'
import 'server-only'

/** @remarks Links the session user `userId` to `orgId` as a customer; idempotent. */
export async function linkCustomerOrg(userId: string, orgId: string): Promise<void> {
  if (!userId || !orgId) return
  const db = await sessionDb()
  must(
    await db
      .from('org_links')
      .upsert(
        { user_id: userId, org_id: orgId, linked_at: new Date().toISOString() },
        { onConflict: 'user_id,org_id', ignoreDuplicates: true },
      ),
  )
}

export async function listLinkedOrgIds(userId: string): Promise<string[]> {
  if (!userId) return []
  const db = await sessionDb()
  const rows = must(await db.from('org_links').select('org_id').eq('user_id', userId))
  return rows.map((r) => r.org_id)
}

export async function isLinkedToOrg(userId: string, orgId: string): Promise<boolean> {
  if (!userId || !orgId) return false
  const db = await sessionDb()
  const rows = must(
    await db.from('org_links').select('org_id').eq('user_id', userId).eq('org_id', orgId).limit(1),
  )
  return rows.length > 0
}

export type LinkedEstablishment = {
  orgId: string
  name: string
}

export async function listMyCustomerEstablishments(userId: string): Promise<LinkedEstablishment[]> {
  const orgIds = await listLinkedOrgIds(userId)
  if (orgIds.length === 0) return []
  const nameById = await getPublicOrgNamesByIds(orgIds)
  return orgIds
    .map((orgId) => {
      const name = nameById.get(orgId)
      return { orgId, name: name && name.length > 0 ? name : orgId }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
