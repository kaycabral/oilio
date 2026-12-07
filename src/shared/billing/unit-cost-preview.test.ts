import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listUnitPlans: vi.fn(),
  retrieve: vi.fn(),
  stripePriceId: vi.fn<(tier: string, cycle: string) => string | null>(),
}))

vi.mock('@/shared/billing/stripe-client', () => ({
  getStripe: () => ({ prices: { retrieve: mocks.retrieve } }),
}))
vi.mock('@/shared/org/billing-read', () => ({ listUnitPlans: mocks.listUnitPlans }))
vi.mock('@/shared/billing/stripe-prices', () => ({ stripePriceId: mocks.stripePriceId }))
vi.mock('@cbrl/log', () => ({ logger: { error: vi.fn() } }))

import { getUnitAdditionCost } from './unit-cost-preview'

const unit = (billingCycle: string | null) => ({
  unitId: 'u1',
  billing: billingCycle ? { billingCycle } : null,
  plan: { tier: 'pro', paused: false },
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.stripePriceId.mockImplementation((_tier, cycle) => `price_${cycle}`)
})

describe('getUnitAdditionCost', () => {
  it('is free for the first unit of an org', async () => {
    mocks.listUnitPlans.mockResolvedValue([])
    await expect(getUnitAdditionCost('org-1')).resolves.toEqual({ charged: false })
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })

  it('costs one monthly Pro plan next to an existing unit', async () => {
    mocks.listUnitPlans.mockResolvedValue([unit(null)])
    mocks.retrieve.mockResolvedValue({ unit_amount: 12400, currency: 'brl' })

    await expect(getUnitAdditionCost('org-1')).resolves.toEqual({
      charged: true,
      preview: { monthlyCents: 12400, currency: 'brl' },
    })
    expect(mocks.retrieve).toHaveBeenCalledWith('price_monthly')
  })

  it('follows the cycle the org already pays and shows it per month', async () => {
    mocks.listUnitPlans.mockResolvedValue([unit('annual')])
    mocks.retrieve.mockResolvedValue({ unit_amount: 120000, currency: 'brl' })

    await expect(getUnitAdditionCost('org-1')).resolves.toEqual({
      charged: true,
      preview: { monthlyCents: 10000, currency: 'brl' },
    })
  })

  it('is charged without an amount when the price is unknown or Stripe fails', async () => {
    mocks.listUnitPlans.mockResolvedValue([unit(null)])
    mocks.stripePriceId.mockReturnValueOnce(null)
    await expect(getUnitAdditionCost('org-1')).resolves.toEqual({ charged: true, preview: null })

    mocks.retrieve.mockResolvedValueOnce({ unit_amount: null, currency: 'brl' })
    await expect(getUnitAdditionCost('org-1')).resolves.toEqual({ charged: true, preview: null })

    mocks.retrieve.mockRejectedValueOnce(new Error('stripe down'))
    await expect(getUnitAdditionCost('org-1')).resolves.toEqual({ charged: true, preview: null })
  })
})
