'use server'

import { orgOffersPlans } from '@/domain'
import { isCapabilityLocked } from '@/features/billing/adapters/capability-lock'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { requireCan } from '@/shared/org/membership'
import { loadCustomersAndPlans, type CustomerLite, type PlanLite } from './load-subscription-form'

export type SubscriptionFormData =
  | { ok: true; customers: CustomerLite[]; plans: PlanLite[] }
  | { ok: false; reason: 'forbidden' | 'locked' }

export async function loadSubscriptionFormAction(): Promise<SubscriptionFormData> {
  const r = await requireCan('canManageSubscriptions')
  if (!r.ok) return { ok: false, reason: 'forbidden' }
  const orgId = r.ctx.membership.orgId
  if (await isCapabilityLocked(orgId, 'plans.recurring')) return { ok: false, reason: 'locked' }
  const { units, activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  if (!orgOffersPlans(units)) return { ok: false, reason: 'forbidden' }
  return { ok: true, ...(await loadCustomersAndPlans(orgId, activeUnitId)) }
}
