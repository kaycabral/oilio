import { beforeEach, describe, expect, it, vi } from 'vitest'

import { callsOf, type FakeQuery } from '@/shared/db/test/fake-db'

const mocks = vi.hoisted(() => ({
  requireCan: vi.fn(),
  requireRecurringCan: vi.fn(),
  readRows: vi.fn<() => Record<string, unknown>[]>(() => []),
  queries: [] as FakeQuery[],
  getSubscriptionPlanById: vi.fn(),
  getCurrentTier: vi.fn<() => Promise<'free' | 'pro' | 'max'>>(() => Promise.resolve('max')),
}))

vi.mock('@/shared/org/membership', () => ({
  requireCan: mocks.requireCan,
  requireRecurringCan: mocks.requireRecurringCan,
}))

vi.mock('@/shared/org/billing-read', () => ({ getCurrentTier: mocks.getCurrentTier }))
vi.mock('@/shared/db/client', async () => {
  const { fakeDb } = await import('@/shared/db/test/fake-db')
  return {
    sessionDb: () => {
      const db = fakeDb((query) =>
        query.calls.some((c) => c.method === 'update') ? [{ id: 'sub-1' }] : mocks.readRows(),
      )
      mocks.queries = db.queries
      return Promise.resolve(db)
    },
  }
})
vi.mock('@/shared/org/subscription-plan-read', () => ({
  getSubscriptionPlanById: mocks.getSubscriptionPlanById,
}))
vi.mock('@/features/notifications/adapters/reactor-dispatch', () => ({
  dispatchNotificationReactions: vi.fn(() => Promise.resolve(undefined)),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { changeSubscriptionPlan, createSubscription } from './subscriptions.actions'

function updates(): (readonly unknown[])[] {
  return mocks.queries.flatMap((q) => callsOf(q, 'update'))
}

function makeCtx() {
  return {
    ok: true as const,
    ctx: {
      session: { uid: 'user-1' },
      membership: { orgId: 'org-1', accessKind: 'owner' as const, userId: 'user-1' },
    },
  }
}

const CURRENT_PLAN_SNAPSHOT = {
  planId: 'plan-a',
  name: 'Plano A',
  priceCents: 9000,
  billingCycle: 'monthly' as const,
  includedItemIds: ['svc-corte'],
  includedCategoryIds: ['corte'],
  usageLimit: { kind: 'unlimited' as const },
}

function subscriptionRow({
  status,
  plan = CURRENT_PLAN_SNAPSHOT,
}: {
  status: string
  plan?: unknown
}) {
  const cancelled = status === 'cancelled' || status === 'cancelled_for_non_payment'
  return {
    org_id: 'org-1',
    id: 'sub-1',
    unit_id: 'u1',
    last_event_version: 1,
    customer_id: 'c1',
    customer_user_id: 'user-9',
    status,
    billing_cycle: 'monthly',
    cancel_at_period_end: false,
    next_charge_date: null,
    past_due_cycles: 0,
    past_due_threshold: 2,
    cancellation_reason: null,
    cancelled_at: cancelled ? '2026-06-01T00:00:00.000Z' : null,
    plan,
    current_period: {
      startAt: '2026-06-01T00:00:00.000Z',
      endAt: '2026-07-01T00:00:00.000Z',
      consumed: 0,
    },
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-06-01T00:00:00.000Z',
  }
}

function stubReads({
  subscription,
  plan,
}: {
  subscription: Record<string, unknown> | null
  plan?: unknown
}) {
  mocks.readRows.mockReturnValue(subscription === null ? [] : [subscription])
  mocks.getSubscriptionPlanById.mockResolvedValue(plan ?? null)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('createSubscription — tier gate (brief 0088)', () => {
  it('rejeita no tier Free: assinar CONSOME plans.recurring (parede de backend)', async () => {
    mocks.requireRecurringCan.mockResolvedValue({
      ok: false,
      error: 'Planos e assinaturas estão disponíveis no plano Pro. Faça upgrade para continuar.',
    })

    const form = new FormData()
    form.set('customerId', 'c1')
    form.set('planId', 'plan-a')
    const r = await createSubscription(form)

    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('Pro')
    expect(mocks.getSubscriptionPlanById).not.toHaveBeenCalled()
    expect(updates()).toHaveLength(0)
  })
})

describe('changeSubscriptionPlan', () => {
  it('rejeita se RBAC falha', async () => {
    mocks.requireRecurringCan.mockResolvedValue({ ok: false, error: 'Sem permissão' })
    expect(await changeSubscriptionPlan('sub-1', 'plan-b')).toEqual({
      ok: false,
      error: 'Sem permissão',
    })
  })

  it('rejeita planId vazio', async () => {
    mocks.requireRecurringCan.mockResolvedValue(makeCtx())
    const r = await changeSubscriptionPlan('sub-1', '   ')
    expect(r).toEqual({ ok: false, error: 'Plano de destino é obrigatório' })
  })

  it('rejeita assinatura inexistente', async () => {
    mocks.requireRecurringCan.mockResolvedValue(makeCtx())
    stubReads({ subscription: null })
    const r = await changeSubscriptionPlan('sub-1', 'plan-b')
    expect(r).toEqual({ ok: false, error: 'Assinatura não encontrada' })
  })

  it('rejeita assinatura cancelada', async () => {
    mocks.requireRecurringCan.mockResolvedValue(makeCtx())
    stubReads({
      subscription: subscriptionRow({ status: 'cancelled' }),
      plan: { id: 'plan-b', active: true },
    })
    const r = await changeSubscriptionPlan('sub-1', 'plan-b')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('cancelada')
  })

  it('rejeita troca para o mesmo plano (idempotente)', async () => {
    mocks.requireRecurringCan.mockResolvedValue(makeCtx())
    stubReads({
      subscription: subscriptionRow({ status: 'active' }),
      plan: { id: 'plan-a', active: true },
    })
    const r = await changeSubscriptionPlan('sub-1', 'plan-a')
    expect(r).toEqual({ ok: false, error: 'Assinatura já está nesse plano' })
    expect(updates()).toHaveLength(0)
  })

  it('rejeita plano de destino inexistente', async () => {
    mocks.requireRecurringCan.mockResolvedValue(makeCtx())
    stubReads({ subscription: subscriptionRow({ status: 'active' }) })
    const r = await changeSubscriptionPlan('sub-1', 'plan-b')
    expect(r).toEqual({ ok: false, error: 'Plano de destino não encontrado' })
  })

  it('rejeita plano de destino inativo', async () => {
    mocks.requireRecurringCan.mockResolvedValue(makeCtx())
    stubReads({
      subscription: subscriptionRow({ status: 'active' }),
      plan: { id: 'plan-b', active: false },
    })
    const r = await changeSubscriptionPlan('sub-1', 'plan-b')
    expect(r).toEqual({ ok: false, error: 'Plano de destino está inativo' })
  })

  it('recusa plano de outra unidade', async () => {
    mocks.requireRecurringCan.mockResolvedValue(makeCtx())
    stubReads({
      subscription: subscriptionRow({ status: 'active' }),
      plan: { id: 'plan-b', active: true, unitId: 'u2' },
    })
    const r = await changeSubscriptionPlan('sub-1', 'plan-b')
    expect(r).toEqual({ ok: false, error: 'Plano de destino não está disponível nesta unidade' })
  })

  it('fluxo feliz: emite plan_changed com snapshot fresco do plano de destino', async () => {
    mocks.requireRecurringCan.mockResolvedValue(makeCtx())
    stubReads({
      subscription: subscriptionRow({ status: 'active' }),
      plan: {
        id: 'plan-b',
        orgId: 'org-1',
        unitId: 'u1',
        name: 'Plano B',
        description: null,
        active: true,
        archivedAt: null,
        priceCents: 15000,
        billingCycle: 'quarterly',
        includedItemIds: ['svc-corte', 'svc-barba'],
        includedCategoryIds: ['corte', 'barba'],
        usageLimit: { kind: 'unlimited' },
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
    })

    const r = await changeSubscriptionPlan('sub-1', 'plan-b')
    expect(r).toEqual({ ok: true })

    const [patch] = updates()[0] ?? []
    if (typeof patch !== 'object' || patch === null) throw new Error('expected an update')
    const payload: Record<string, unknown> = { ...patch }
    const plan = payload.plan
    if (typeof plan !== 'object' || plan === null)
      throw new Error('expected a plan snapshot object')
    const planRecord: Record<string, unknown> = { ...plan }
    expect(planRecord.planId).toBe('plan-b')
    expect(planRecord.priceCents).toBe(15000)
    expect(planRecord.includedItemIds).toEqual(['svc-corte', 'svc-barba'])
    expect(planRecord.billingCycle).toBe('monthly')
  })
})
