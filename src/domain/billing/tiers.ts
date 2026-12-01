import { z } from 'zod'

export const TIERS = ['free', 'pro', 'advanced'] as const
export const Tier = z.literal(TIERS)
export type Tier = z.infer<typeof Tier>

export const BILLING_CYCLES = ['monthly', 'annual'] as const
export const BillingCycle = z.literal(BILLING_CYCLES)
export type BillingCycle = z.infer<typeof BillingCycle>

export const TIER_ORDER: readonly Tier[] = TIERS

export function tierLevel(tier: Tier): number {
  return TIER_ORDER.indexOf(tier)
}

export function isAtLeast(actual: Tier, required: Tier): boolean {
  return tierLevel(actual) >= tierLevel(required)
}
