import { getStripe } from '@/shared/billing/stripe-client'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { getUnitBilling } from '@/shared/org/billing-read'
import { logger } from '@cbrl/log'
import 'server-only'

/** @remarks
 * A unit leaving the org (archived or deleted) stops its own Pro subscription
 * at the end of the period already paid: archiving never keeps charging.
 * Call it before deleting the unit, while its billing row still exists.
 */
export async function endUnitSubscription(orgId: string, unitId: string): Promise<void> {
  try {
    const billing = await getUnitBilling(orgId, unitId)
    if (!billing?.stripeSubscriptionId) return
    if (billing.status === 'canceled' || billing.cancelAtPeriodEnd) return
    await getStripe().subscriptions.update(billing.stripeSubscriptionId, {
      cancel_at_period_end: true,
    })
  } catch (err) {
    logger.error('failed', { scope: 'endUnitSubscription', orgId, unitId, err })
  }
}

function isMissingSubscription(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'resource_missing'
}

/** @remarks
 * Ends every Oilio subscription of an org right away, before the business is
 * erased: nothing is left billing a business that no longer exists. Returns
 * whether all of them stopped; the caller must not erase the org otherwise.
 */
export async function stopOrgSubscriptions(orgId: string): Promise<boolean> {
  const db = await sessionDb()
  const [units, org] = await Promise.all([
    db.from('unit_billing').select('stripe_subscription_id, status').eq('org_id', orgId),
    db.from('org_billing').select('stripe_subscription_id, status').eq('org_id', orgId),
  ])
  const live = [...must(units), ...must(org)].flatMap((row) =>
    row.stripe_subscription_id && row.status !== 'canceled' ? [row.stripe_subscription_id] : [],
  )
  const stripe = getStripe()
  for (const subscriptionId of live) {
    try {
      await stripe.subscriptions.cancel(subscriptionId)
    } catch (err) {
      if (isMissingSubscription(err)) continue
      logger.error('failed', { scope: 'stopOrgSubscriptions', orgId, err })
      return false
    }
  }
  return true
}
