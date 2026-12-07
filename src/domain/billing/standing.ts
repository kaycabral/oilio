import type { OrgBillingStatus } from '../types/org-billing'
import { type Tier } from './tiers'

export const NOTICE_DAYS = 7
export const GRACE_DAYS = 14

const DAY_MS = 24 * 60 * 60 * 1000

export type BillingPhase = 'ok' | 'notice' | 'warning' | 'restricted'

export type BillingStanding = {
  phase: BillingPhase
  restrictsAt: string | null
  daysLeft: number
}

function phaseAfter(elapsedDays: number): BillingPhase {
  if (elapsedDays >= GRACE_DAYS) return 'restricted'
  if (elapsedDays >= NOTICE_DAYS) return 'warning'
  return 'notice'
}

/** @remarks Where an org stands, given since when a payment is due. */
export function billingStanding(paymentDueSince: string | null, now: Date): BillingStanding {
  if (!paymentDueSince) return { phase: 'ok', restrictsAt: null, daysLeft: 0 }
  const since = new Date(paymentDueSince).getTime()
  const restrictsAt = since + GRACE_DAYS * DAY_MS
  const elapsedDays = Math.floor((now.getTime() - since) / DAY_MS)
  const phase = phaseAfter(elapsedDays)
  const daysLeft = Math.max(0, Math.ceil((restrictsAt - now.getTime()) / DAY_MS))
  return { phase, restrictsAt: new Date(restrictsAt).toISOString(), daysLeft }
}

/** @remarks The tier features follow: a paid tier pauses to Free once restricted. */
export function effectiveTier(tier: Tier, standing: BillingStanding): Tier {
  return standing.phase === 'restricted' ? 'free' : tier
}

/** @remarks
 * A failed charge starts the grace clock (kept from the first failure); a paid
 * subscription stops it. A cancellation keeps it: the debt is still open.
 */
export function nextPaymentDueSince(
  current: string | null,
  status: OrgBillingStatus,
  now: string,
): string | null {
  if (status === 'past_due') return current ?? now
  if (status === 'active' || status === 'trialing') return null
  return current
}
