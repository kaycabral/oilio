import { getStripe } from '@/shared/billing/stripe-client'
import { stripePriceId } from '@/shared/billing/stripe-prices'
import { listUnitPlans } from '@/shared/org/billing-read'
import { logger } from '@cbrl/log'
import 'server-only'

export type UnitCostPreview = {
  monthlyCents: number
  currency: string
}

export type UnitAdditionCost =
  { charged: false } | { charged: true; preview: UnitCostPreview | null }

/** @remarks
 * Every unit of a multi-unit org has its own Pro subscription (#240): a new
 * unit next to an existing one costs one more Pro plan, paid from the unit's
 * payment notice. The first unit of an org costs nothing.
 */
export async function getUnitAdditionCost(orgId: string): Promise<UnitAdditionCost> {
  const units = await listUnitPlans(orgId)
  if (units.length === 0) return { charged: false }

  const cycle = units.find((u) => u.billing?.billingCycle)?.billing?.billingCycle ?? 'monthly'
  const priceId = stripePriceId('pro', cycle)
  if (!priceId) return { charged: true, preview: null }

  try {
    const price = await getStripe().prices.retrieve(priceId)
    if (price.unit_amount === null) return { charged: true, preview: null }
    const monthlyCents = cycle === 'annual' ? Math.round(price.unit_amount / 12) : price.unit_amount
    return { charged: true, preview: { monthlyCents, currency: price.currency } }
  } catch (err) {
    logger.error('failed', { scope: 'getUnitAdditionCost', orgId, err })
    return { charged: true, preview: null }
  }
}
