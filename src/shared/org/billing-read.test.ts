import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readRows: vi.fn<() => Promise<Record<string, unknown>[]>>(),
}))

vi.mock('@/shared/db/client', async () => {
  const { fakeDb } = await import('@/shared/db/test/fake-db')
  return { sessionDb: () => Promise.resolve(fakeDb(() => mocks.readRows())) }
})

import { freeOrgBilling, getOrgBilling, getOrgBillingStanding, getOrgTier } from './billing-read'

function billingRow(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    org_id: 'org-1',
    id: 'org-1',
    last_event_version: 3,
    tier: 'pro',
    status: 'active',
    billing_cycle: 'monthly',
    unit_quantity: 2,
    stripe_customer_id: 'cus_123',
    stripe_subscription_id: 'sub_123',
    current_period_end: '2026-08-01T00:00:00.000Z',
    cancel_at_period_end: false,
    payment_due_since: null,
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-07-01T00:00:00.000Z',
    ...over,
  }
}

beforeEach(() => {
  mocks.readRows.mockReset()
})

describe('freeOrgBilling', () => {
  it('is the Free baseline: free/active, 1 unit, no Stripe object', () => {
    const free = freeOrgBilling('org-x')
    expect(free).toMatchObject({
      orgId: 'org-x',
      id: 'org-x',
      tier: 'free',
      status: 'active',
      billingCycle: null,
      unitQuantity: 1,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    })
  })
})

describe('getOrgBilling', () => {
  it('returns the real state when a row exists', async () => {
    mocks.readRows.mockResolvedValue([billingRow()])

    const billing = await getOrgBilling('org-1')

    expect(billing.tier).toBe('pro')
    expect(billing.status).toBe('active')
    expect(billing.billingCycle).toBe('monthly')
    expect(billing.unitQuantity).toBe(2)
    expect(billing.stripeCustomerId).toBe('cus_123')
    expect(billing.stripeSubscriptionId).toBe('sub_123')
    expect(billing.cancelAtPeriodEnd).toBe(false)
  })

  it('falls back to Free when no row exists (no backfill — brief 0071 AC-03)', async () => {
    mocks.readRows.mockResolvedValue([])

    const billing = await getOrgBilling('org-empty')

    expect(billing).toEqual(freeOrgBilling('org-empty'))
    expect(billing.tier).toBe('free')
  })

  it('reads one row per call', async () => {
    mocks.readRows.mockResolvedValue([])

    await getOrgBilling('org-scope')

    expect(mocks.readRows).toHaveBeenCalledTimes(1)
  })

  it('decodes a canceled, cancel-at-period-end annual row faithfully', async () => {
    mocks.readRows.mockResolvedValue([
      billingRow({
        tier: 'max',
        status: 'canceled',
        billing_cycle: 'annual',
        cancel_at_period_end: true,
      }),
    ])

    const billing = await getOrgBilling('org-1')

    expect(billing.tier).toBe('max')
    expect(billing.status).toBe('canceled')
    expect(billing.billingCycle).toBe('annual')
    expect(billing.cancelAtPeriodEnd).toBe(true)
  })
})

describe('getOrgTier', () => {
  it('returns just the tier from the row', async () => {
    mocks.readRows.mockResolvedValue([billingRow({ tier: 'max' })])
    expect(await getOrgTier('org-1')).toBe('max')
  })

  it('returns free when no row exists', async () => {
    mocks.readRows.mockResolvedValue([])
    expect(await getOrgTier('org-empty')).toBe('free')
  })
})

describe('getOrgTier with a payment due', () => {
  const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString()

  it('keeps the paid tier during the grace period', async () => {
    mocks.readRows.mockResolvedValue([billingRow({ payment_due_since: daysAgo(10) })])
    expect(await getOrgTier('org-1')).toBe('pro')
  })

  it('pauses to Free once the grace period ends', async () => {
    mocks.readRows.mockResolvedValue([billingRow({ payment_due_since: daysAgo(15) })])
    expect(await getOrgTier('org-1')).toBe('free')
    expect((await getOrgBillingStanding('org-1')).phase).toBe('restricted')
  })
})
