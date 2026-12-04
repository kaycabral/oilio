import type { BillingCycle, Tier } from '@/domain/billing/tiers'
import { requireEnv } from '@cbrl/env'
import 'server-only'

type ChargeableTier = 'pro'

const PRICE_ENV: Record<ChargeableTier, Record<BillingCycle, string>> = {
  pro: {
    monthly: 'STRIPE_PRICE_PRO_MONTHLY',
    annual: 'STRIPE_PRICE_PRO_ANNUAL',
  },
}

export function isChargeableTier(tier: Tier): tier is ChargeableTier {
  return tier === 'pro'
}

export function stripePriceId(tier: Tier, cycle: BillingCycle): string | null {
  if (!isChargeableTier(tier)) return null
  return requireEnv(PRICE_ENV[tier][cycle])
}

export function tierFromPriceId(priceId: string): { tier: Tier; cycle: BillingCycle } | null {
  for (const tier of ['pro'] as const) {
    for (const cycle of ['monthly', 'annual'] as const) {
      if (requireEnv(PRICE_ENV[tier][cycle]) === priceId) return { tier, cycle }
    }
  }
  return null
}
