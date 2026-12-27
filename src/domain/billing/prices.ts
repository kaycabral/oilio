import type { BillingCycle, Tier } from './tiers'

export const TIER_MONTHLY_PRICE_BRL: Readonly<
  Record<Tier, Readonly<Record<BillingCycle, number>>>
> = {
  free: { monthly: 0, annual: 0 },
  pro: { monthly: 149, annual: 124 },
  max: { monthly: 249, annual: 207 },
}

export function tierPriceLabel(tier: Tier, cycle: BillingCycle): string {
  return `R$ ${TIER_MONTHLY_PRICE_BRL[tier][cycle]}`
}
