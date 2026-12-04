import { z } from 'zod'

import { type Tier } from './tiers'

export const CAPABILITIES = [
  'plans.recurring',
  'commissions',
  'copilot.profit_goal',
  'reports.sales',
  'units.unlimited',
  'team.unlimited',
  'support.priority',
] as const
export const Capability = z.literal(CAPABILITIES)
export type Capability = z.infer<typeof Capability>

const PRO_CAPABILITIES: readonly Capability[] = [
  'plans.recurring',
  'commissions',
  'copilot.profit_goal',
  'reports.sales',
  'units.unlimited',
  'team.unlimited',
  'support.priority',
]

export const TIER_CAPABILITIES: Record<Tier, ReadonlySet<Capability>> = {
  free: new Set<Capability>(['plans.recurring']),
  pro: new Set<Capability>(PRO_CAPABILITIES),
  max: new Set<Capability>(PRO_CAPABILITIES),
}

export function hasCapability(tier: Tier, capability: Capability): boolean {
  return TIER_CAPABILITIES[tier].has(capability)
}
