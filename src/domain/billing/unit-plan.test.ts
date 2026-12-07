import { describe, expect, it } from 'vitest'

import type { StoredUnitBilling } from '../types/unit-billing'
import { orgTier, unitBillingBadge, unitPlan } from './unit-plan'

const since = '2026-12-01T12:00:00.000Z'
const at = (days: number) => new Date(Date.parse(since) + days * 24 * 60 * 60 * 1000)

function billing(overrides: Partial<StoredUnitBilling> = {}): StoredUnitBilling {
  return {
    orgId: 'org',
    unitId: 'u1',
    tier: 'pro',
    status: 'active',
    billingCycle: 'monthly',
    stripeSubscriptionId: 'sub_1',
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    paymentDueSince: null,
    createdAt: since,
    updatedAt: since,
    ...overrides,
  }
}

const unpaid = (status: StoredUnitBilling['status']) =>
  billing({ status, stripeSubscriptionId: null, paymentDueSince: since })

describe('unitPlan', () => {
  it('runs a held unit on Pro whatever its billing', () => {
    expect(
      unitPlan({ billing: unpaid('incomplete'), held: true, activeUnitCount: 2, now: at(30) }),
    ).toEqual({
      tier: 'pro',
      standing: { phase: 'ok', restrictsAt: null, daysLeft: 0 },
      paused: false,
    })
  })

  it('makes a unit with no billing Free', () => {
    expect(unitPlan({ billing: null, held: false, activeUnitCount: 1, now: at(0) })).toMatchObject({
      tier: 'free',
      paused: false,
      standing: { phase: 'ok' },
    })
  })

  it('runs a paid subscription on its tier', () => {
    expect(
      unitPlan({ billing: billing({ tier: 'max' }), held: false, activeUnitCount: 3, now: at(0) }),
    ).toMatchObject({ tier: 'max', paused: false, standing: { phase: 'ok' } })
    expect(
      unitPlan({
        billing: billing({ status: 'trialing' }),
        held: false,
        activeUnitCount: 1,
        now: at(0),
      }).tier,
    ).toBe('pro')
  })

  it('keeps Pro through the grace period of a debt', () => {
    const plan = unitPlan({
      billing: unpaid('incomplete'),
      held: false,
      activeUnitCount: 2,
      now: at(8),
    })
    expect(plan).toMatchObject({ tier: 'pro', paused: false, standing: { phase: 'warning' } })
  })

  it('pauses an unpaid unit of a multi-unit org after the grace period', () => {
    const plan = unitPlan({
      billing: unpaid('canceled'),
      held: false,
      activeUnitCount: 2,
      now: at(14),
    })
    expect(plan).toMatchObject({ tier: 'free', paused: true, standing: { phase: 'restricted' } })
  })

  it('drops a single past-due unit to Free after the grace period, without pausing it', () => {
    const plan = unitPlan({
      billing: unpaid('past_due'),
      held: false,
      activeUnitCount: 1,
      now: at(15),
    })
    expect(plan).toMatchObject({ tier: 'free', paused: false, standing: { phase: 'restricted' } })
  })

  it('keeps Pro on a single past-due unit during the grace period', () => {
    const plan = unitPlan({
      billing: unpaid('past_due'),
      held: false,
      activeUnitCount: 1,
      now: at(2),
    })
    expect(plan).toMatchObject({ tier: 'pro', standing: { phase: 'notice' } })
  })

  it('makes a single unit whose subscription ended plain Free, with no notice', () => {
    for (const status of ['canceled', 'incomplete'] as const) {
      expect(
        unitPlan({ billing: unpaid(status), held: false, activeUnitCount: 1, now: at(2) }),
      ).toMatchObject({ tier: 'free', paused: false, standing: { phase: 'ok' } })
    }
  })
})

describe('orgTier', () => {
  const ok = { phase: 'ok' as const, restrictsAt: null, daysLeft: 0 }

  it('is Free with no running paid unit', () => {
    expect(orgTier([])).toBe('free')
    expect(orgTier([{ tier: 'free', standing: ok, paused: false }])).toBe('free')
  })

  it('follows the best running unit and ignores paused ones', () => {
    expect(
      orgTier([
        { tier: 'free', standing: ok, paused: true },
        { tier: 'pro', standing: ok, paused: false },
        { tier: 'max', standing: ok, paused: true },
      ]),
    ).toBe('pro')
    expect(
      orgTier([
        { tier: 'pro', standing: ok, paused: false },
        { tier: 'max', standing: ok, paused: false },
      ]),
    ).toBe('max')
  })
})

describe('unitBillingBadge', () => {
  const ok = { phase: 'ok' as const, restrictsAt: null, daysLeft: 0 }
  const due = { phase: 'notice' as const, restrictsAt: since, daysLeft: 3 }

  it('reads paused, due, Free and paid units', () => {
    expect(unitBillingBadge({ tier: 'free', standing: due, paused: true })).toBe('paused')
    expect(unitBillingBadge({ tier: 'pro', standing: due, paused: false })).toBe('due')
    expect(unitBillingBadge({ tier: 'free', standing: ok, paused: false })).toBe('free')
    expect(unitBillingBadge({ tier: 'pro', standing: ok, paused: false })).toBe('paid')
  })
})
