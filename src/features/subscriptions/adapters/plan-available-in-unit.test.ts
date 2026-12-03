import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/shared/org/customer-read', () => ({}))
vi.mock('@/shared/org/subscription-plan-read', () => ({}))

const { planAvailableInUnit } = await import('./load-subscription-form')

describe('planAvailableInUnit', () => {
  it('offers a plan without allowlist in every unit', () => {
    expect(planAvailableInUnit({ unitAllowlist: null }, 'u1')).toBe(true)
    expect(planAvailableInUnit({ unitAllowlist: [] }, 'u1')).toBe(true)
    expect(planAvailableInUnit({}, 'u1')).toBe(true)
  })

  it('offers an allowlisted plan only in its units', () => {
    expect(planAvailableInUnit({ unitAllowlist: ['u1'] }, 'u1')).toBe(true)
    expect(planAvailableInUnit({ unitAllowlist: ['u1'] }, 'u2')).toBe(false)
  })
})
