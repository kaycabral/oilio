import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import 'server-only'

export const NFCE_AUTOMATIC_RETRIES = 5

/** @remarks Sales whose NFC-e is still pending after the automatic retries gave up: someone has to issue them again from the sale. */
export async function loadStuckNfceOrderIds(orgId: string, unitId: string): Promise<string[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('fiscal_documents')
      .select('order_id')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .eq('status', 'pending')
      .gte('retry_attempts', NFCE_AUTOMATIC_RETRIES)
      .order('created_at', { ascending: false })
      .limit(20),
  )
  return [...new Set(rows.map((row) => row.order_id))]
}
