import {
  isItemCoveredBySubscription,
  remainingUsage,
  type Subscription,
  type SubscriptionStatus,
} from '@/domain'
import { formatBRLFromCents } from '@cbrl/br/money'

export type CustomerPlanSummary = {
  planName: string
  status: Extract<SubscriptionStatus, 'active' | 'past_due'>
  includedItemIds: string[]
  includedCategoryIds: string[]
  usage: { used: number; limit: number } | null
}

/** @remarks What the booking dialog says about the plan: a line under the customer and a note under the service. */
export function appointmentPlanHints(
  plan: CustomerPlanSummary | null | undefined,
  service: { id: string; categoryId: string | null } | undefined,
): { customerLine: string | null; serviceNote: string | null } {
  if (!plan) return { customerLine: null, serviceNote: null }
  return {
    customerLine: customerPlanLine(plan),
    serviceNote: service ? servicePlanNote(servicePlanFit(plan, service)) : null,
  }
}

const PLAN_BEARING: ReadonlySet<SubscriptionStatus> = new Set(['active', 'past_due'])

/** @remarks One summary per customer: an active subscription wins over a past-due one, then the oldest. */
export function summarizeCustomerPlans(
  subscriptions: readonly Subscription[],
): Record<string, CustomerPlanSummary> {
  const ranked = [...subscriptions]
    .filter((s) => PLAN_BEARING.has(s.status))
    .sort(
      (a, b) =>
        Number(b.status === 'active') - Number(a.status === 'active') ||
        a.createdAt.localeCompare(b.createdAt),
    )
  const byCustomer: Record<string, CustomerPlanSummary> = {}
  for (const sub of ranked) {
    if (byCustomer[sub.customerId]) continue
    const limit = sub.plan.usageLimit
    byCustomer[sub.customerId] = {
      planName: sub.plan.name,
      status: sub.status === 'active' ? 'active' : 'past_due',
      includedItemIds: sub.plan.includedItemIds,
      includedCategoryIds: sub.plan.includedCategoryIds,
      usage:
        limit.kind === 'count'
          ? { used: Math.min(sub.currentPeriod.consumed, limit.quantity), limit: limit.quantity }
          : null,
    }
  }
  return byCustomer
}

export type ServicePlanFit = 'covered' | 'no_balance' | 'not_in_plan' | 'inactive'

/** @remarks How a service relates to the customer's plan; null when the customer has no plan. */
export function servicePlanFit(
  plan: CustomerPlanSummary | null | undefined,
  service: { id: string; categoryId: string | null },
): ServicePlanFit | null {
  if (!plan) return null
  if (!isItemCoveredBySubscription(plan, service)) return 'not_in_plan'
  if (plan.status !== 'active') return 'inactive'
  if (
    plan.usage &&
    remainingUsage(plan.usage.used, { kind: 'count', quantity: plan.usage.limit }) === 0
  ) {
    return 'no_balance'
  }
  return 'covered'
}

/** @remarks Text beside a service in the picker: "Incluso no plano" when covered, else its price. */
export function serviceOptionDetail(priceCents: number, fit: ServicePlanFit | null): string {
  return fit === 'covered' ? 'Incluso no plano' : formatBRLFromCents(priceCents)
}

/** @remarks Discreet note under the service when the plan won't cover it; null when nothing to say. */
export function servicePlanNote(fit: ServicePlanFit | null): string | null {
  switch (fit) {
    case 'not_in_plan':
      return 'Fora do plano · cobrado à parte'
    case 'no_balance':
      return 'Usos do plano esgotados no período · cobrado à parte'
    case 'inactive':
      return 'Assinatura em atraso · cobrado à parte até regularizar'
    default:
      return null
  }
}

/** @remarks One line under the customer, e.g. "Plano Max · 3 de 4 usos no período". */
export function customerPlanLine(plan: CustomerPlanSummary): string {
  const usage = plan.usage ? ` · ${plan.usage.used} de ${plan.usage.limit} usos no período` : ''
  const status = plan.status === 'past_due' ? ' · em atraso' : ''
  return `${plan.planName}${usage}${status}`
}
