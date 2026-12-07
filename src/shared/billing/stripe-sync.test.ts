import type * as Log from '@cbrl/log'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getUnitBilling: vi.fn(),
  update: vi.fn(),
  logError: vi.fn<Log.Logger['error']>(),
}))

vi.mock('@/shared/billing/stripe-client', () => ({
  getStripe: () => ({ subscriptions: { update: mocks.update } }),
}))
vi.mock('@/shared/org/billing-read', () => ({ getUnitBilling: mocks.getUnitBilling }))
vi.mock('@cbrl/log', async (importOriginal) => ({
  ...(await importOriginal<typeof Log>()),
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: mocks.logError },
}))

import { endUnitSubscription } from './stripe-sync'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('endUnitSubscription', () => {
  it('cancels the unit subscription at the end of the paid period', async () => {
    mocks.getUnitBilling.mockResolvedValue({
      stripeSubscriptionId: 'sub_1',
      status: 'active',
      cancelAtPeriodEnd: false,
    })

    await endUnitSubscription('org-1', 'u1')

    expect(mocks.getUnitBilling).toHaveBeenCalledWith('org-1', 'u1')
    expect(mocks.update).toHaveBeenCalledWith('sub_1', { cancel_at_period_end: true })
  })

  it('does nothing without a subscription, or when it is already ending', async () => {
    mocks.getUnitBilling.mockResolvedValueOnce(null)
    await endUnitSubscription('org-1', 'u1')
    mocks.getUnitBilling.mockResolvedValueOnce({ stripeSubscriptionId: null, status: 'incomplete' })
    await endUnitSubscription('org-1', 'u1')
    mocks.getUnitBilling.mockResolvedValueOnce({
      stripeSubscriptionId: 'sub_1',
      status: 'canceled',
      cancelAtPeriodEnd: false,
    })
    await endUnitSubscription('org-1', 'u1')
    mocks.getUnitBilling.mockResolvedValueOnce({
      stripeSubscriptionId: 'sub_1',
      status: 'active',
      cancelAtPeriodEnd: true,
    })
    await endUnitSubscription('org-1', 'u1')

    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('logs and swallows a Stripe failure', async () => {
    mocks.getUnitBilling.mockResolvedValue({
      stripeSubscriptionId: 'sub_1',
      status: 'active',
      cancelAtPeriodEnd: false,
    })
    mocks.update.mockRejectedValue(new Error('stripe down'))

    await expect(endUnitSubscription('org-1', 'u1')).resolves.toBeUndefined()
    expect(mocks.logError).toHaveBeenCalled()
  })
})
