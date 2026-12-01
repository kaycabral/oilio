import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { getCustomerUserId } from '@/shared/org/customer-read'
import { AuthzError } from '@/shared/org/membership'
import 'server-only'

export async function assertCustomerNotBlocked(orgId: string, userId: string): Promise<void> {
  if (!userId) return
  const db = await sessionDb()
  const rows = must(
    await db
      .from('customers')
      .select('id')
      .eq('org_id', orgId)
      .eq('user_id', userId)
      .not('archived_at', 'is', null)
      .limit(1),
  )
  if (rows.length > 0) {
    throw new AuthzError(
      `Customer ${userId} is blocked in org ${orgId} — write rejected (LGPD art. 18 block, brief 0032 AC-11)`,
    )
  }
}

export async function assertCustomerIdNotBlocked(orgId: string, customerId: string): Promise<void> {
  const userId = await getCustomerUserId(orgId, customerId)
  if (!userId) return
  await assertCustomerNotBlocked(orgId, userId)
}
