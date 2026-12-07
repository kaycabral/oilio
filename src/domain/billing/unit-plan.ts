import type { StoredUnitBilling } from '../types/unit-billing'
import { type BillingStanding, billingStanding } from './standing'
import { type Tier, tierLevel } from './tiers'

const OK: BillingStanding = { phase: 'ok', restrictsAt: null, daysLeft: 0 }

/** @remarks
 * What a unit runs on. `paused`: an unpaid unit of a multi-unit org past its
 * grace period, read-only until paid or archived.
 */
export type UnitPlan = {
  tier: Tier
  standing: BillingStanding
  paused: boolean
}

export type UnitPlanInput = {
  billing: StoredUnitBilling | null
  held: boolean
  activeUnitCount: number
  now: Date
}

const FREE: UnitPlan = { tier: 'free', standing: OK, paused: false }

/** @remarks
 * The single rule behind every plan check of a unit:
 * - a held unit (billing not started yet) runs on Pro;
 * - a unit with no billing row is Free (the org's single unit);
 * - a paid subscription runs on its tier;
 * - a debt keeps the tier through the grace period, then a multi-unit org's
 *   unit pauses and a single unit drops to Free;
 * - a single unit whose subscription ended is simply Free.
 */
export function unitPlan({ billing, held, activeUnitCount, now }: UnitPlanInput): UnitPlan {
  if (held) return { tier: 'pro', standing: OK, paused: false }
  if (!billing) return FREE
  if (billing.status === 'active' || billing.status === 'trialing') {
    return { tier: billing.tier, standing: OK, paused: false }
  }
  const multiUnit = activeUnitCount >= 2
  if (!multiUnit && billing.status !== 'past_due') return FREE

  const standing = billingStanding(billing.paymentDueSince, now)
  if (standing.phase !== 'restricted') return { tier: billing.tier, standing, paused: false }
  return { tier: 'free', standing, paused: multiUnit }
}

/** @remarks What org-wide features follow: the best plan among the units still running. */
export function orgTier(plans: readonly UnitPlan[]): Tier {
  return plans
    .filter((plan) => !plan.paused)
    .reduce<Tier>(
      (best, plan) => (tierLevel(plan.tier) > tierLevel(best) ? plan.tier : best),
      'free',
    )
}

/** @remarks How a unit's billing reads in the units list and the unit switcher. */
export type UnitBillingBadge = 'free' | 'paid' | 'due' | 'paused'

export function unitBillingBadge(plan: UnitPlan): UnitBillingBadge {
  if (plan.paused) return 'paused'
  if (plan.standing.phase !== 'ok') return 'due'
  return plan.tier === 'free' ? 'free' : 'paid'
}
