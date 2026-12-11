import { type BillingCycle } from '@/domain'
import { listActiveCustomersInUnit } from '@/shared/org/customer-read'
import { listSubscriptionPlansForUnit } from '@/shared/org/subscription-plan-read'
import 'server-only'

export type CustomerLite = { id: string; name: string; mobile?: string }
export type PlanLite = {
  id: string
  name: string
  priceCents: number
  billingCycle: BillingCycle
  active: boolean
}

export async function loadCustomersAndPlans(
  orgId: string,
  unitId: string | null,
): Promise<{ customers: CustomerLite[]; plans: PlanLite[] }> {
  const [customers, plans] = await Promise.all([
    listActiveCustomersInUnit(orgId, unitId),
    unitId === null ? Promise.resolve([]) : listSubscriptionPlansForUnit(orgId, unitId),
  ])
  return {
    customers: customers
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
      .map((c) => ({ id: c.id, name: c.name, mobile: c.mobile ?? undefined })),
    plans: plans
      .filter((p) => p.active && !p.archivedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        priceCents: p.priceCents,
        billingCycle: p.billingCycle,
        active: p.active,
      })),
  }
}
