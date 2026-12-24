import { orgOffersPlans, type Subscription } from '@/domain'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import 'server-only'
import { loadActiveSubscriptionForCustomer } from './order-financial-read'

/** @remarks The customer's active subscription, ignored when the business no longer schedules appointments (#555). */
export async function loadCoveringSubscription(
  orgId: string,
  customerId: string,
): Promise<Subscription | null> {
  const sub = await loadActiveSubscriptionForCustomer(orgId, customerId)
  if (!sub) return null
  return orgOffersPlans(await listUnitsForOrg(orgId)) ? sub : null
}
