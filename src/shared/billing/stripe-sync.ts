import { getStripe } from '@/shared/billing/stripe-client'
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
