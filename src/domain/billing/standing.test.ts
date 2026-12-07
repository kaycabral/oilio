import { describe, expect, it } from 'vitest'

import { GRACE_DAYS, billingStanding, effectiveTier, nextPaymentDueSince } from './standing'

const since = '2026-12-06T12:00:00.000Z'
const at = (days: number) => new Date(Date.parse(since) + days * 24 * 60 * 60 * 1000)

describe('billingStanding', () => {
  it('is ok when nothing is due', () => {
    expect(billingStanding(null, at(0))).toEqual({ phase: 'ok', restrictsAt: null, daysLeft: 0 })
  })

  it('gives plain notice in the first week', () => {
    expect(billingStanding(since, at(0))).toMatchObject({ phase: 'notice', daysLeft: 14 })
    expect(billingStanding(since, at(6.9)).phase).toBe('notice')
  })

  it('warns strongly in the second week', () => {
    expect(billingStanding(since, at(7)).phase).toBe('warning')
    expect(billingStanding(since, at(11))).toMatchObject({ phase: 'warning', daysLeft: 3 })
  })

  it('restricts from day 14 on', () => {
    expect(billingStanding(since, at(GRACE_DAYS))).toEqual({
      phase: 'restricted',
      restrictsAt: at(14).toISOString(),
      daysLeft: 0,
    })
    expect(billingStanding(since, at(40)).phase).toBe('restricted')
  })
})

describe('effectiveTier', () => {
  it('keeps the paid tier until restricted', () => {
    expect(effectiveTier('pro', billingStanding(since, at(10)))).toBe('pro')
    expect(effectiveTier('max', billingStanding(null, at(0)))).toBe('max')
  })

  it('pauses to Free once restricted', () => {
    expect(effectiveTier('pro', billingStanding(since, at(14)))).toBe('free')
  })
})

describe('nextPaymentDueSince', () => {
  const now = '2026-12-10T00:00:00.000Z'

  it('starts the clock on the first failed charge and keeps it on retries', () => {
    expect(nextPaymentDueSince(null, 'past_due', now)).toBe(now)
    expect(nextPaymentDueSince(since, 'past_due', now)).toBe(since)
  })

  it('stops the clock once the subscription is paid', () => {
    expect(nextPaymentDueSince(since, 'active', now)).toBeNull()
    expect(nextPaymentDueSince(since, 'trialing', now)).toBeNull()
  })

  it('starts or keeps the clock on a cancellation or an incomplete checkout', () => {
    expect(nextPaymentDueSince(since, 'canceled', now)).toBe(since)
    expect(nextPaymentDueSince(null, 'canceled', now)).toBe(now)
    expect(nextPaymentDueSince(null, 'incomplete', now)).toBe(now)
  })
})
