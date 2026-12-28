import type { Order, OrderItem } from '@/domain'
import { withLineTotal } from '@/domain'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getCurrentTier: vi.fn<() => Promise<'free' | 'pro' | 'max'>>(),
  getUnitPlan: vi.fn<() => Promise<{ tier: 'free' | 'pro' | 'max' }>>(),
  loadActiveSubscriptionForCustomer: vi.fn(),
  listOrgMembers: vi.fn<() => Promise<Array<{ userId: string; name: string; role?: string }>>>(),
}))

vi.mock('@/shared/org/billing-read', () => ({
  getCurrentTier: mocks.getCurrentTier,
  getUnitPlan: mocks.getUnitPlan,
}))
vi.mock('./order-financial-read', () => ({
  loadActiveSubscriptionForCustomer: mocks.loadActiveSubscriptionForCustomer,
  loadOrderById: vi.fn(),
}))
vi.mock('@/shared/org/membership', () => ({ listOrgMembers: mocks.listOrgMembers }))

const { resolveSubscriptionConsumption, resolveCommissionAccrual } =
  await import('./order-write-helpers')

function coveredItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return withLineTotal({
    id: 'item-1',
    kind: 'service',
    refId: 'svc-1',
    name: 'Corte',
    quantity: 1,
    unitPriceCents: 5000,
    commission: { kind: 'percentage', value: 10 },
    attributedUserId: 'member-1',
    coverage: 'subscription',
    subscriptionId: null,
    ...overrides,
  })
}

function orderWith(items: OrderItem[]): Order {
  return {
    id: 'order-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    customerId: 'cust-1',
    appointmentId: null,
    items,
    discountCents: 0,
    subtotalCents: 5000,
    totalCents: 5000,
    status: 'open',
    closedAt: null,
    paymentMethod: null,
    createdAt: '2026-06-01T12:00:00.000Z',
    updatedAt: '2026-06-01T12:00:00.000Z',
  }
}

describe('order close — conditional tier gate (brief 0088 AC-02)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.loadActiveSubscriptionForCustomer.mockResolvedValue(null)
    mocks.listOrgMembers.mockResolvedValue([])
  })

  it('Free: passa do gate (1 plano incluso) e resolve a assinatura ativa do cliente', async () => {
    mocks.getCurrentTier.mockResolvedValue('free')

    await resolveSubscriptionConsumption('org-1', orderWith([coveredItem()]), false)

    expect(mocks.loadActiveSubscriptionForCustomer).toHaveBeenCalledWith('org-1', 'cust-1')
  })

  it('Pro: passa do gate e resolve a assinatura ativa do cliente (fluxo completo no integration)', async () => {
    mocks.getCurrentTier.mockResolvedValue('pro')
    mocks.loadActiveSubscriptionForCustomer.mockResolvedValue(null)

    await resolveSubscriptionConsumption('org-1', orderWith([coveredItem()]), false)

    expect(mocks.loadActiveSubscriptionForCustomer).toHaveBeenCalledWith('org-1', 'cust-1')
  })

  it('Free: commissions do not accrue (effect suppressed)', async () => {
    mocks.getUnitPlan.mockResolvedValue({ tier: 'free' })

    const accrual = await resolveCommissionAccrual({
      orgId: 'org-1',
      unitId: 'unit-1',
      paymentMethod: 'cash',
    })

    expect(accrual).toEqual({ accrue: false, memberNames: {} })
    expect(mocks.listOrgMembers).not.toHaveBeenCalled()
  })

  it('Pro: commissions accrue with the member names', async () => {
    mocks.getUnitPlan.mockResolvedValue({ tier: 'pro' })
    mocks.listOrgMembers.mockResolvedValue([{ userId: 'member-1', name: 'Zé' }])

    const accrual = await resolveCommissionAccrual({
      orgId: 'org-1',
      unitId: 'unit-1',
      paymentMethod: 'cash',
    })

    expect(accrual).toEqual({ accrue: true, memberNames: { 'member-1': 'Zé' } })
  })

  it('no payment method: nothing accrues', async () => {
    const accrual = await resolveCommissionAccrual({
      orgId: 'org-1',
      unitId: 'unit-1',
      paymentMethod: null,
    })

    expect(accrual.accrue).toBe(false)
    expect(mocks.getUnitPlan).not.toHaveBeenCalled()
  })
})
