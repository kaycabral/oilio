import { getStripe } from '@/shared/billing/stripe-client'
import type { OilioClient } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { logger } from '@cbrl/log'
import 'server-only'

const LIVE_STATUSES = ['active', 'trialing', 'past_due'] as const

async function activeUnitCount(db: OilioClient, orgId: string): Promise<number> {
  const rows = must(await db.from('units').select('id').eq('org_id', orgId).is('archived_at', null))
  return rows.length
}

async function syncQuantity(
  db: OilioClient,
  billing: { org_id: string; stripe_subscription_id: string; unit_quantity: number },
): Promise<void> {
  const quantity = Math.max(1, await activeUnitCount(db, billing.org_id))
  if (quantity === billing.unit_quantity) return
  const stripe = getStripe()
  const subscription = await stripe.subscriptions.retrieve(billing.stripe_subscription_id)
  const item = subscription.items.data[0]
  if (!item) return
  await stripe.subscriptions.update(billing.stripe_subscription_id, {
    items: [{ id: item.id, quantity }],
    proration_behavior: 'create_prorations',
  })
}

/** @remarks
 * Brings every live Stripe subscription's quantity in line with the org's
 * active units. `db` is the service client of the cron route (no user).
 */
export async function reconcileBillingQuantities(db: OilioClient): Promise<number> {
  const rows = must(
    await db
      .from('org_billing')
      .select('org_id, stripe_subscription_id, unit_quantity')
      .not('stripe_customer_id', 'is', null)
      .not('stripe_subscription_id', 'is', null)
      .in('status', [...LIVE_STATUSES])
      .order('org_id'),
  )
  let swept = 0
  for (const row of rows) {
    const subscriptionId = row.stripe_subscription_id
    if (!subscriptionId) continue
    try {
      await syncQuantity(db, { ...row, stripe_subscription_id: subscriptionId })
    } catch (err) {
      logger.error('failed', { scope: 'reconcileBillingQuantities', orgId: row.org_id, err })
    }
    swept++
  }
  return swept
}
