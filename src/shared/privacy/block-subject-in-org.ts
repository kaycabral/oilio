import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { eraseCustomerCascadeInOrg } from '@/shared/privacy/erase-customer-cascade'
import 'server-only'

export type BlockSubjectResult = {
  blocked: boolean
  archivedCustomers: number
  hadActiveSubscription: boolean
}

/**
 * @remarks LGPD block of a subject in one org: the global `users` row is
 * untouched; the org cancels what is running and archives its customer rows.
 */
export async function blockSubjectInOrg(
  orgId: string,
  userId: string,
): Promise<BlockSubjectResult> {
  if (!userId) return { blocked: false, archivedCustomers: 0, hadActiveSubscription: false }

  const cascade = await eraseCustomerCascadeInOrg(orgId, userId)
  const archivedCustomers = await archiveCustomerShadows(orgId, userId)

  return {
    blocked: true,
    archivedCustomers,
    hadActiveSubscription: cascade.hadActiveSubscription,
  }
}

async function archiveCustomerShadows(orgId: string, userId: string): Promise<number> {
  const db = await sessionDb()
  const now = new Date().toISOString()
  const rows = must(
    await db
      .from('customers')
      .update({ archived_at: now, updated_at: now })
      .eq('org_id', orgId)
      .eq('user_id', userId)
      .select('id'),
  )
  return rows.length
}
