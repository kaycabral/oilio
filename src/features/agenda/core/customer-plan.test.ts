import type { Subscription } from '@/domain'
import { describe, expect, it } from 'vitest'
import {
  customerPlanLine,
  serviceOptionDetail,
  servicePlanFit,
  servicePlanNote,
  summarizeCustomerPlans,
  type CustomerPlanSummary,
} from './customer-plan'

function sub(overrides: Partial<Subscription> & { planName?: string } = {}): Subscription {
  const { planName = 'Mensal', ...rest } = overrides
  return {
    id: 's1',
    orgId: 'o1',
    unitId: 'u1',
    customerId: 'c1',
    customerUserId: null,
    plan: {
      planId: 'p1',
      name: planName,
      priceCents: 10000,
      billingCycle: 'monthly',
      includedItemIds: ['corte'],
      includedCategoryIds: [],
      usageLimit: { kind: 'count', quantity: 4 },
    },
    status: 'active',
    currentPeriod: { startAt: '2026-12-01', endAt: '2026-12-31', consumed: 3 },
    cancelAtPeriodEnd: false,
    nextChargeDate: null,
    pastDueCycles: 0,
    pastDueThreshold: 2,
    cancellationReason: null,
    cancelledAt: null,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...rest,
  }
}

const plan: CustomerPlanSummary = {
  planName: 'Mensal',
  status: 'active',
  includedItemIds: ['corte'],
  includedCategoryIds: ['barba-cat'],
  usage: { used: 1, limit: 4 },
}

describe('summarizeCustomerPlans', () => {
  it('keys by customer, regardless of a linked account', () => {
    const out = summarizeCustomerPlans([sub()])
    expect(out.c1).toEqual({
      planName: 'Mensal',
      status: 'active',
      includedItemIds: ['corte'],
      includedCategoryIds: [],
      usage: { used: 3, limit: 4 },
    })
  })

  it('prefers an active subscription over a past-due one', () => {
    const out = summarizeCustomerPlans([
      sub({ id: 'a', status: 'past_due', planName: 'Antigo', createdAt: '2026-01-01' }),
      sub({ id: 'b', status: 'active', planName: 'Atual', createdAt: '2026-06-01' }),
    ])
    expect(out.c1?.planName).toBe('Atual')
  })

  it('ignores cancelled subscriptions and reports unlimited plans without usage', () => {
    const out = summarizeCustomerPlans([
      sub({ customerId: 'gone', status: 'cancelled', cancelledAt: '2026-11-02' }),
      sub({ customerId: 'free', plan: { ...sub().plan, usageLimit: { kind: 'unlimited' } } }),
    ])
    expect(out.gone).toBeUndefined()
    expect(out.free?.usage).toBeNull()
  })
})

describe('servicePlanFit', () => {
  it('is null without a plan', () => {
    expect(servicePlanFit(null, { id: 'corte', categoryId: null })).toBeNull()
  })
  it('covers items by id or category', () => {
    expect(servicePlanFit(plan, { id: 'corte', categoryId: null })).toBe('covered')
    expect(servicePlanFit(plan, { id: 'barba', categoryId: 'barba-cat' })).toBe('covered')
  })
  it('flags services outside the plan', () => {
    expect(servicePlanFit(plan, { id: 'luzes', categoryId: 'quimica' })).toBe('not_in_plan')
  })
  it('flags an exhausted balance and a past-due plan', () => {
    const used = { ...plan, usage: { used: 4, limit: 4 } }
    expect(servicePlanFit(used, { id: 'corte', categoryId: null })).toBe('no_balance')
    const late = { ...plan, status: 'past_due' as const }
    expect(servicePlanFit(late, { id: 'corte', categoryId: null })).toBe('inactive')
  })
})

describe('labels', () => {
  it('shows the price unless the plan covers the service', () => {
    expect(serviceOptionDetail(5000, null)).toMatch(/R\$\s?50,00/)
    expect(serviceOptionDetail(5000, 'not_in_plan')).toMatch(/R\$\s?50,00/)
    expect(serviceOptionDetail(5000, 'covered')).toBe('Incluso no plano')
  })
  it('only notes services charged apart', () => {
    expect(servicePlanNote('covered')).toBeNull()
    expect(servicePlanNote(null)).toBeNull()
    expect(servicePlanNote('not_in_plan')).toBe('Fora do plano · cobrado à parte')
  })
  it('summarizes the plan in one line', () => {
    expect(customerPlanLine(plan)).toBe('Mensal · 1 de 4 usos no período')
    expect(customerPlanLine({ ...plan, usage: null, status: 'past_due' })).toBe(
      'Mensal · em atraso',
    )
  })
})
