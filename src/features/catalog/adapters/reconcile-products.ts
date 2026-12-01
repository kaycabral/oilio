import type { OilioClient } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { resolveGate } from '@/shared/product'

type PendingItem = { org_id: string; id: string; gtin14: string | null }

/** @remarks
 * Resolves the GTIN of every catalog product flagged `reconciliation_pending`,
 * across orgs. `db` is the trusted cron client (service role); an item whose
 * lookup fails stays pending for the next run.
 */
export async function reconcilePendingProducts(
  db: OilioClient,
  now: Date = new Date(),
): Promise<number> {
  const pending = must(
    await db.from('catalog_items').select('org_id, id, gtin14').eq('reconciliation_pending', true),
  )
  let reconciled = 0
  for (const item of pending) {
    if (await reconcileOne(db, item, now)) reconciled++
  }
  return reconciled
}

async function reconcileOne(db: OilioClient, item: PendingItem, now: Date): Promise<boolean> {
  try {
    let gtin14: string | null = null
    if (item.gtin14) {
      const outcome = await resolveGate(item.gtin14).catch(() => null)
      if (outcome === null) return false
      gtin14 = outcome.kind === 'skipped' ? item.gtin14 : outcome.gtin14
    }
    const at = now.toISOString()
    must(
      await db
        .from('catalog_items')
        .update({
          gtin14,
          reconciliation_pending: false,
          reconciliation_last_attempt: at,
          updated_at: at,
        })
        .eq('org_id', item.org_id)
        .eq('id', item.id),
    )
    return true
  } catch {
    return false
  }
}
