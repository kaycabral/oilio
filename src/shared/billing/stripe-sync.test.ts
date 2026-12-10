import type * as Log from '@cbrl/log'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getUnitBilling: vi.fn(),
  update: vi.fn(),
  cancel: vi.fn(),
  billingRows: { unit_billing: [] as unknown[], org_billing: [] as unknown[] },
  logError: vi.fn<Log.Logger['error']>(),
}))

vi.mock('@/shared/billing/stripe-client', () => ({
  getStripe: () => ({ subscriptions: { update: mocks.update, cancel: mocks.cancel } }),
}))
vi.mock('@/shared/db/client', () => ({
  sessionDb: () =>
    Promise.resolve({
      from: (table: 'unit_billing' | 'org_billing') => ({
        select: () => ({
          eq: () => Promise.resolve({ data: mocks.billingRows[table], error: null }),
        }),
      }),
    }),
}))
vi.mock('@/shared/org/billing-read', () => ({ getUnitBilling: mocks.getUnitBilling }))
vi.mock('@cbrl/log', async (importOriginal) => ({
  ...(await importOriginal<typeof Log>()),
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: mocks.logError },
}))

import { endUnitSubscription, stopOrgSubscriptions } from './stripe-sync'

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

describe('stopOrgSubscriptions', () => {
  it('cancels every live subscription of the org right away', async () => {
    mocks.billingRows.unit_billing = [
      { stripe_subscription_id: 'sub_u1', status: 'active' },
      { stripe_subscription_id: 'sub_u2', status: 'canceled' },
      { stripe_subscription_id: null, status: 'incomplete' },
    ]
    mocks.billingRows.org_billing = [{ stripe_subscription_id: 'sub_org', status: 'past_due' }]
    mocks.cancel.mockResolvedValue({})

    await expect(stopOrgSubscriptions('org-1')).resolves.toBe(true)
    expect(mocks.cancel.mock.calls).toEqual([['sub_u1'], ['sub_org']])
  })

  it('treats a subscription Stripe no longer has as stopped', async () => {
    mocks.billingRows.unit_billing = [{ stripe_subscription_id: 'sub_gone', status: 'active' }]
    mocks.billingRows.org_billing = []
    mocks.cancel.mockRejectedValue(
      Object.assign(new Error('missing'), { code: 'resource_missing' }),
    )

    await expect(stopOrgSubscriptions('org-1')).resolves.toBe(true)
  })

  it('reports a Stripe failure so the business is not erased', async () => {
    mocks.billingRows.unit_billing = [{ stripe_subscription_id: 'sub_u1', status: 'active' }]
    mocks.billingRows.org_billing = []
    mocks.cancel.mockRejectedValue(new Error('stripe down'))

    await expect(stopOrgSubscriptions('org-1')).resolves.toBe(false)
    expect(mocks.logError).toHaveBeenCalled()
  })
})
