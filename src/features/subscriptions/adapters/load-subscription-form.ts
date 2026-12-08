import { type BillingCycle } from '@/domain'
import { listActiveCustomersInUnit } from '@/shared/org/customer-read'
import { listSubscriptionPlansForOrg } from '@/shared/org/subscription-plan-read'
import 'server-only'

export type CustomerLite = { id: string; name: string; mobile?: string }
export type PlanLite = {
  id: string
  name: string
  priceCents: number
  billingCycle: BillingCycle
  active: boolean
}

export function planAvailableInUnit(
  plan: { unitAllowlist?: readonly string[] | null },
  unitId: string | null,
): boolean {
  if (!unitId || !plan.unitAllowlist || plan.unitAllowlist.length === 0) return true
  return plan.unitAllowlist.includes(unitId)
}

export async function loadCustomersAndPlans(
  orgId: string,
  unitId: string | null,
): Promise<{ customers: CustomerLite[]; plans: PlanLite[] }> {
  const [customers, plans] = await Promise.all([
    listActiveCustomersInUnit(orgId, unitId),
    listSubscriptionPlansForOrg(orgId),
  ])
  return {
    customers: customers
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
      .map((c) => ({ id: c.id, name: c.name, mobile: c.mobile ?? undefined })),
    plans: plans
      .filter((p) => p.active && !p.archivedAt && planAvailableInUnit(p, unitId))
      .map((p) => ({
        id: p.id,
        name: p.name,
        priceCents: p.priceCents,
        billingCycle: p.billingCycle,
        active: p.active,
      })),
  }
}
