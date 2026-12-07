import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  readRows: vi.fn<(table: string) => Promise<Record<string, unknown>[]>>(),
}))

vi.mock('@/shared/db/client', async () => {
  const { fakeDb } = await import('@/shared/db/test/fake-db')
  return { sessionDb: () => Promise.resolve(fakeDb((q) => mocks.readRows(q.table))) }
})

import {
  freeOrgBilling,
  getOrgBilling,
  getOrgTier,
  getUnitPlan,
  listUnitPlans,
} from './billing-read'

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

const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString()

function unitBillingRow(
  unitId: string,
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    org_id: 'org-1',
    unit_id: unitId,
    tier: 'pro',
    status: 'active',
    billing_cycle: 'monthly',
    stripe_subscription_id: `sub_${unitId}`,
    current_period_end: null,
    cancel_at_period_end: false,
    payment_due_since: null,
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-07-01T00:00:00.000Z',
    ...over,
  }
}

function withTables(tables: {
  units: string[]
  billing?: Record<string, unknown>[]
  holds?: string[]
}) {
  mocks.readRows.mockImplementation((table) => {
    if (table === 'units') return Promise.resolve(tables.units.map((id) => ({ id })))
    if (table === 'unit_billing') return Promise.resolve(tables.billing ?? [])
    if (table === 'unit_billing_holds') {
      return Promise.resolve((tables.holds ?? []).map((unit_id) => ({ unit_id })))
    }
    return Promise.resolve([])
  })
}

const unpaid = (unitId: string, days: number) =>
  unitBillingRow(unitId, {
    status: 'incomplete',
    stripe_subscription_id: null,
    payment_due_since: daysAgo(days),
  })

describe('listUnitPlans', () => {
  it('gives each active unit its plan', async () => {
    withTables({ units: ['u1', 'u2'], billing: [unitBillingRow('u1'), unpaid('u2', 15)] })
    const plans = await listUnitPlans('org-1')
    expect(plans.map((p) => [p.unitId, p.plan.tier, p.plan.paused])).toEqual([
      ['u1', 'pro', false],
      ['u2', 'free', true],
    ])
  })

  it('runs a held unit on Pro', async () => {
    withTables({ units: ['u1', 'u2'], billing: [unpaid('u2', 20)], holds: ['u2'] })
    const plans = await listUnitPlans('org-1')
    expect(plans.find((p) => p.unitId === 'u2')?.plan).toMatchObject({
      tier: 'pro',
      paused: false,
    })
  })
})

describe('getUnitPlan', () => {
  it('is Free for no unit or an unknown unit', async () => {
    withTables({ units: ['u1'], billing: [unitBillingRow('u1')] })
    expect((await getUnitPlan('org-1', null)).tier).toBe('free')
    expect((await getUnitPlan('org-1', 'gone')).tier).toBe('free')
  })

  it('keeps Pro during the grace period of an unpaid unit', async () => {
    withTables({ units: ['u1', 'u2'], billing: [unpaid('u1', 10), unpaid('u2', 10)] })
    expect(await getUnitPlan('org-1', 'u1')).toMatchObject({
      tier: 'pro',
      standing: { phase: 'warning' },
    })
  })
})

describe('getOrgTier', () => {
  it('is Free for a single unit without billing', async () => {
    withTables({ units: ['u1'] })
    expect(await getOrgTier('org-1')).toBe('free')
  })

  it('is Pro while at least one unit runs on Pro', async () => {
    withTables({ units: ['u1', 'u2'], billing: [unitBillingRow('u1'), unpaid('u2', 20)] })
    expect(await getOrgTier('org-1')).toBe('pro')
  })

  it('is Free once every unit is paused', async () => {
    withTables({ units: ['u1', 'u2'], billing: [unpaid('u1', 20), unpaid('u2', 20)] })
    expect(await getOrgTier('org-1')).toBe('free')
  })
})
