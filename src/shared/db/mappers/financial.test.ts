import type { Appointment } from '@/domain/types/appointment'
import type { CashMovement } from '@/domain/types/cash-movement'
import type { Charge } from '@/domain/types/charge'
import type { Commission } from '@/domain/types/commission'
import type { FixedCost, FixedCostOverride } from '@/domain/types/fixed-cost'
import type { Goal } from '@/domain/types/goal'
import type { MessageTemplate } from '@/domain/types/message-template'
import type { Order } from '@/domain/types/order'
import type { Subscription } from '@/domain/types/subscription'
import type { SubscriptionPlan } from '@/domain/types/subscription-plan'
import type { Tables } from '@/shared/db/database.types'
import { appointmentFromRow, appointmentToRow } from '@/shared/db/mappers/appointment'
import { cashMovementFromRow, cashMovementToRow } from '@/shared/db/mappers/cash-movement'
import { chargeFromRow, chargeToRow } from '@/shared/db/mappers/charge'
import { commissionFromRow, commissionToRow } from '@/shared/db/mappers/commission'
import { fixedCostFromRow, fixedCostToRow } from '@/shared/db/mappers/fixed-cost'
import {
  fixedCostOverrideFromRow,
  fixedCostOverrideToRow,
} from '@/shared/db/mappers/fixed-cost-override'
import { goalFromRow, goalToRow } from '@/shared/db/mappers/goal'
import { messageTemplateFromRow, messageTemplateToRow } from '@/shared/db/mappers/message-template'
import { orderFromRow, orderToRow } from '@/shared/db/mappers/order'
import { subscriptionFromRow, subscriptionToRow } from '@/shared/db/mappers/subscription'
import {
  subscriptionPlanFromRow,
  subscriptionPlanIncludedCategoryRows,
  subscriptionPlanIncludedItemRows,
  subscriptionPlanToRow,
} from '@/shared/db/mappers/subscription-plan'
import { describe, expect, it } from 'vitest'

function fill<R>(defaults: R, insert: Partial<R>): R {
  return { ...defaults, ...insert }
}

describe('order mapper', () => {
  const order: Order = {
    id: 'ord-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    customerId: 'cust-1',
    appointmentId: null,
    status: 'closed',
    items: [
      {
        id: 'it-1',
        kind: 'service',
        refId: 'svc-1',
        name: 'Corte',
        quantity: 1,
        unitPriceCents: 5000,
        totalCents: 5000,
        commission: { kind: 'percentage', value: 50 },
        attributedUserId: 'user-1',
      },
    ],
    discountCents: 0,
    discountPercent: null,
    number: 1,
    sentAt: null,
    subtotalCents: 5000,
    totalCents: 5000,
    closedAt: '2026-06-01T12:00:00.000Z',
    paymentMethod: 'pix',
    createdAt: '2026-06-01T10:00:00.000Z',
    updatedAt: '2026-06-01T12:00:00.000Z',
  }

  const defaults: Tables<'orders'> = fill(
    {
      appointment_id: null,
      client_ref: null,
      covered_subscription_id: null,
      offline_sold_at: null,
      payments: null,
      cash_received_cents: null,
      invoice_note: null,
      closed_at: null,
      customer_id: null,
      payment_method: null,
      created_at: '',
      discount_cents: 0,
      discount_percent: null,
      number: 1,
      sent_at: null,
      share_token: null,
      id: '',
      items: [],
      org_id: '',
      status: '',
      subtotal_cents: 0,
      total_cents: 0,
      unit_id: '',
      updated_at: '2026-06-01T12:00:00.000Z',
    },
    {},
  )

  it('round-trips a closed order', () => {
    expect(orderFromRow(fill(defaults, orderToRow(order)))).toEqual(order)
  })

  it('an open order carries no payment method nor closedAt', () => {
    const row = orderToRow({ ...order, status: 'open', closedAt: null, paymentMethod: null })
    expect(row.payment_method).toBeNull()
    expect(row.closed_at).toBeNull()
  })
})

describe('commission mapper', () => {
  const commission: Commission = {
    id: 'com-1',
    orgId: 'org-1',
    orderId: 'ord-1',
    orderItemId: 'it-1',
    attributedUserId: 'user-1',
    attributedMemberName: 'Zé',
    itemKind: 'service',
    itemName: 'Corte',
    itemTotalCents: 5000,
    commissionKind: 'percentage',
    commissionValue: 50,
    amountCents: 2500,
    liquidationStatus: 'pendente',
    createdAt: '2026-06-01T12:00:00.000Z',
  }
  const defaults: Tables<'commissions'> = {
    amount_cents: 0,
    attributed_member_name: '',
    attributed_user_id: '',
    commission_kind: '',
    commission_value: 0,
    created_at: '',
    id: '',
    item_kind: '',
    item_name: '',
    item_total_cents: 0,
    liquidation_status: '',
    order_id: '',
    order_item_id: '',
    org_id: '',
    paid_at: null,
    payment_proof: null,
  }

  it('round-trips the ledger fields', () => {
    expect(commissionFromRow(fill(defaults, commissionToRow(commission)))).toMatchObject({
      id: 'com-1',
      attributedUserId: 'user-1',
      amountCents: 2500,
      liquidationStatus: 'pendente',
    })
  })

  it('a paid commission keeps paidAt; a paid one without date falls back to null', () => {
    const paid = commissionToRow({
      ...commission,
      liquidationStatus: 'pago',
      paidAt: '2026-06-02T00:00:00.000Z',
    })
    expect(paid.liquidation_status).toBe('pago')
    expect(paid.paid_at).toBe('2026-06-02T00:00:00.000Z')
    const noDate = commissionToRow({ ...commission, liquidationStatus: 'pago', paidAt: undefined })
    expect(noDate.paid_at).toBeNull()
  })
})

describe('cash-movement mapper', () => {
  const sale: CashMovement = {
    id: 'cm-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    kind: 'sale',
    direction: 'in',
    amountCents: 5000,
    paymentMethod: 'pix',
    description: null,
    orderId: 'ord-1',
    expenseCategoryId: null,
    recordedByUid: 'user-1',
    createdAt: '2026-06-01T12:00:00.000Z',
  }
  const defaults: Tables<'cash_movements'> = {
    amount_cents: 0,
    created_at: '',
    description: null,
    direction: '',
    expense_category_id: null,
    id: '',
    kind: '',
    order_id: null,
    org_id: '',
    payment_method: null,
    recorded_by_uid: '',
    unit_id: '',
  }

  it('round-trips a sale', () => {
    expect(cashMovementFromRow(fill(defaults, cashMovementToRow(sale)))).toEqual(sale)
  })

  it('non-sale movements drop the payment method; sale_reversal keeps it', () => {
    const despesa = cashMovementToRow({
      ...sale,
      id: 'cm-3',
      kind: 'despesa',
      direction: 'out',
      paymentMethod: null,
      orderId: null,
      expenseCategoryId: 'cat-1',
    })
    expect(despesa.payment_method).toBeNull()
    expect(despesa.expense_category_id).toBe('cat-1')
    const reversal = cashMovementToRow({ ...sale, kind: 'sale_reversal', direction: 'out' })
    expect(reversal.payment_method).toBe('pix')
  })
})

describe('charge mapper', () => {
  const charge: Charge = {
    id: 'chg-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    subscriptionId: 'sub-1',
    customerId: 'cust-1',
    amountCents: 9900,
    periodStartAt: '2026-06-01T00:00:00.000Z',
    periodEndAt: '2026-07-01T00:00:00.000Z',
    dueDate: '2026-06-01T00:00:00.000Z',
    status: 'failed',
    attempts: 2,
    paidAt: null,
    failedAt: '2026-06-02T00:00:00.000Z',
    failureReason: 'card_declined',
    refundedAt: null,
    lastActorUid: null,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  }
  const defaults: Tables<'charges'> = {
    amount_cents: 0,
    attempts: 0,
    created_at: '',
    customer_id: '',
    due_date: '',
    failed_at: null,
    failure_reason: null,
    id: '',
    last_actor_uid: null,
    org_id: '',
    paid_at: null,
    period_end_at: '',
    period_start_at: '',
    refunded_at: null,
    status: '',
    subscription_id: '',
    unit_id: '',
    updated_at: '2026-06-01T00:00:00.000Z',
  }

  it('round-trips a failed charge', () => {
    expect(chargeFromRow(fill(defaults, chargeToRow(charge)))).toEqual(charge)
  })
})

describe('subscription mapper', () => {
  const subscription: Subscription = {
    id: 'sub-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    customerId: 'cust-1',
    customerUserId: 'user-9',
    plan: {
      planId: 'plan-1',
      name: 'Mensal',
      priceCents: 9900,
      billingCycle: 'monthly',
      includedItemIds: ['svc-1'],
      includedCategoryIds: [],
      usageLimit: { kind: 'count', quantity: 4 },
    },
    status: 'active',
    currentPeriod: {
      startAt: '2026-06-01T00:00:00.000Z',
      endAt: '2026-07-01T00:00:00.000Z',
      consumed: 1,
    },
    cancelAtPeriodEnd: false,
    nextChargeDate: '2026-07-01T00:00:00.000Z',
    pastDueCycles: 0,
    pastDueThreshold: 2,
    cancellationReason: null,
    cancelledAt: null,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  }
  const defaults: Tables<'subscriptions'> = {
    billing_cycle: '',
    cancel_at_period_end: false,
    cancellation_reason: null,
    cancelled_at: null,
    created_at: '',
    current_period: {},
    customer_id: '',
    customer_user_id: null,
    id: '',
    next_charge_date: null,
    org_id: '',
    past_due_cycles: 0,
    past_due_threshold: 0,
    plan: {},
    status: '',
    unit_id: '',
    updated_at: '2026-06-01T00:00:00.000Z',
  }

  it('round-trips and denormalizes the billing cycle', () => {
    const row = subscriptionToRow(subscription)
    expect(row.billing_cycle).toBe('monthly')
    expect(subscriptionFromRow(fill(defaults, row))).toEqual(subscription)
  })
})

describe('appointment mapper', () => {
  const appointment: Appointment = {
    id: 'apt-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    memberOperationId: 'pro-1',
    customerId: 'cust-1',
    serviceId: 'svc-1',
    startAt: '2026-06-10T14:00:00.000Z',
    endAt: '2026-06-10T14:30:00.000Z',
    status: 'cancelled',
    servicePriceCentsSnapshot: 5000,
    serviceDurationMinutesSnapshot: 30,
    commissionSnapshot: { kind: 'percentage', value: 50 },
    cancellationPolicySnapshot: null,
    customerUserId: 'user-9',
    memberOperatorUserId: 'user-1',
    attribution: null,
    cancelledAt: '2026-06-05T00:00:00.000Z',
    cancelledBy: 'system',
    cancelledNoticeMinutes: 120,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  }
  const defaults: Tables<'appointments'> = {
    channel: 'staff',
    attribution: null,
    cancellation_policy_snapshot: null,
    commission_snapshot: null,
    created_at: '',
    customer_id: '',
    customer_user_id: '',
    end_at: '',
    ended_at: null,
    id: '',
    member_id: '',
    member_operation_id: '',
    member_operator_user_id: null,
    org_id: '',
    service_duration_minutes_snapshot: 0,
    service_id: '',
    service_price_cents_snapshot: 0,
    start_at: '',
    status: '',
    tracking: null,
    unit_id: '',
    updated_at: '2026-06-01T00:00:00.000Z',
  }

  it('round-trips, packing the tracking fields into one jsonb', () => {
    const row = appointmentToRow(appointment, 'org-1_user-1')
    expect(row.member_id).toBe('org-1_user-1')
    expect(row.tracking).toEqual({
      cancelledAt: '2026-06-05T00:00:00.000Z',
      cancelledBy: 'system',
      cancelledNoticeMinutes: 120,
    })
    expect(appointmentFromRow(fill(defaults, row))).toEqual(appointment)
  })

  it('tolerates a null or non-object tracking blob', () => {
    const row = fill(defaults, appointmentToRow(appointment, 'm'))
    const plain = appointmentFromRow({ ...row, status: 'scheduled', tracking: [] })
    expect(plain.cancelledAt).toBeUndefined()
  })

  it('reads the actual end when one was recorded, and never writes it', () => {
    const row = fill(defaults, appointmentToRow(appointment, 'm'))
    expect(appointmentFromRow(row).endedAt).toBeUndefined()
    const ended = appointmentFromRow({ ...row, ended_at: '2026-06-10 14:20:00+00' })
    expect(ended.endedAt).toBe('2026-06-10T14:20:00.000Z')
    expect(appointmentToRow(ended, 'm')).not.toHaveProperty('ended_at')
  })
})

describe('subscription-plan mapper', () => {
  const plan: SubscriptionPlan = {
    id: 'plan-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    name: 'Mensal',
    description: null,
    priceCents: 9900,
    billingCycle: 'monthly',
    includedItemIds: ['item-1', 'item-2'],
    includedCategoryIds: ['cat-1'],
    usageLimit: { kind: 'unlimited' },
    active: true,
    archivedAt: null,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  }
  const defaults: Tables<'subscription_plans'> = {
    active: false,
    allowed_time_scope: null,
    archived_at: null,
    billing_cycle: '',
    booking_limits: null,
    created_at: '',
    description: null,
    id: '',
    included_category_ids: [],
    included_item_ids: [],
    name: '',
    org_id: '',
    price_cents: 0,
    unit_id: '',
    updated_at: '2026-06-01T00:00:00.000Z',
    usage_limit: {},
    usage_limit_kind: '',
  }

  it('round-trips the plan', () => {
    const row = subscriptionPlanToRow(plan)
    expect(row.usage_limit_kind).toBe('unlimited')
    expect(subscriptionPlanFromRow(fill(defaults, row))).toEqual(plan)
  })

  it('builds the join rows', () => {
    expect(subscriptionPlanIncludedItemRows(plan)).toEqual([
      { org_id: 'org-1', plan_id: 'plan-1', item_id: 'item-1' },
      { org_id: 'org-1', plan_id: 'plan-1', item_id: 'item-2' },
    ])
    expect(subscriptionPlanIncludedCategoryRows(plan)).toEqual([
      { org_id: 'org-1', plan_id: 'plan-1', category_id: 'cat-1' },
    ])
  })
})

describe('fixed-cost, override and goal mappers', () => {
  it('round-trips a fixed cost', () => {
    const cost: FixedCost = {
      id: 'fc-1',
      orgId: 'org-1',
      unitId: 'unit-1',
      seriesId: 'series-1',
      name: 'Aluguel',
      category: 'expense_admin',
      amountCents: 100000,
      effectiveFrom: '2026-06-01T00:00:00.000Z',
      effectiveTo: null,
      archivedAt: null,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    }
    const defaults: Tables<'fixed_costs'> = {
      amount_cents: 0,
      archived_at: null,
      category: '',
      created_at: '',
      effective_from: '',
      effective_to: null,
      id: '',
      name: '',
      org_id: '',
      series_id: '',
      unit_id: '',
      updated_at: '2026-06-01T00:00:00.000Z',
    }
    expect(fixedCostFromRow(fill(defaults, fixedCostToRow(cost)))).toEqual(cost)
  })

  it('round-trips an override', () => {
    const override: FixedCostOverride = {
      id: 'fco-1',
      orgId: 'org-1',
      unitId: 'unit-1',
      seriesId: 'series-1',
      month: '2026-06',
      amountCents: 90000,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    }
    const defaults: Tables<'fixed_cost_overrides'> = {
      amount_cents: 0,
      created_at: '',
      id: '',
      month: '',
      org_id: '',
      series_id: '',
      unit_id: '',
      updated_at: '2026-06-01T00:00:00.000Z',
    }
    expect(fixedCostOverrideFromRow(fill(defaults, fixedCostOverrideToRow(override)))).toEqual(
      override,
    )
  })

  it('round-trips a goal', () => {
    const goal: Goal = {
      id: 'goal-1',
      orgId: 'org-1',
      unitId: 'unit-1',
      period: '2026-06',
      type: 'profit',
      targetCents: 500000,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    }
    const defaults: Tables<'goals'> = {
      created_at: '',
      id: '',
      org_id: '',
      period: '',
      target_cents: 0,
      type: '',
      unit_id: '',
      updated_at: '2026-06-01T00:00:00.000Z',
    }
    expect(goalFromRow(fill(defaults, goalToRow(goal)))).toEqual(goal)
  })
})

describe('message-template mapper', () => {
  const template: MessageTemplate = {
    id: 'birthday',
    orgId: 'org-1',
    type: 'birthday',
    body: 'Feliz aniversário, {cliente_nome}!',
    enabled: true,
    updatedAt: '2026-06-01T00:00:00.000Z',
    lastActorUid: 'user-1',
  }
  const defaults: Tables<'message_templates'> = {
    body: null,
    enabled: false,
    last_actor_uid: null,
    org_id: '',
    type: '',
    updated_at: '2026-06-01T00:00:00.000Z',
  }

  it('round-trips, using the type as id', () => {
    expect(messageTemplateFromRow(fill(defaults, messageTemplateToRow(template)))).toEqual(template)
  })

  it('a null body reads as empty', () => {
    expect(
      messageTemplateFromRow({
        ...defaults,
        org_id: 'o',
        type: 'birthday',
        updated_at: template.updatedAt,
      }).body,
    ).toBe('')
  })
})
