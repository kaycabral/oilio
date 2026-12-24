import {
  type Charge,
  type Customer,
  type Subscription,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '@/domain'
import { isCapabilityLocked } from '@/features/billing/adapters/capability-lock'
import { getSubscriptionById } from '@/features/subscriptions/adapters/subscription-store'
import { sessionDb } from '@/shared/db/client'
import { chargeFromRow } from '@/shared/db/mappers/charge'
import { subscriptionFromRow } from '@/shared/db/mappers/subscription'
import { must } from '@/shared/db/query'
import { filterBySearch } from '@/shared/list/filter-by-search'
import { resolveListSurfaceState, type ListSurfaceState } from '@/shared/list/list-page-state'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getCustomerById, listCustomersForOrg } from '@/shared/org/customer-read'
import { requireCapabilityPage } from '@/shared/org/membership'
import { requireOrgOffersPlans } from '@/shared/org/require-plans'
import { listSubscriptionPlansForUnit } from '@/shared/org/subscription-plan-read'
import 'server-only'

export type SubscriptionsFilter = 'open' | 'cancelled' | 'all'

export type SubscriptionsPageData = {
  subscriptions: Subscription[]
  customers: Record<string, Customer>
  canManage: boolean
  filter: SubscriptionsFilter
  searchQuery: string
  state: ListSurfaceState
  locked: boolean
}

const OPEN_STATUSES: SubscriptionStatus[] = ['active', 'past_due']

async function loadSubscriptionStatusSlice(
  orgId: string,
  unitId: string | null,
  filter: SubscriptionsFilter,
): Promise<Subscription[]> {
  const db = await sessionDb()
  let query = db.from('subscriptions').select('*').eq('org_id', orgId)
  if (unitId) query = query.eq('unit_id', unitId)
  if (filter === 'open') query = query.in('status', OPEN_STATUSES)
  if (filter === 'cancelled') query = query.eq('status', 'cancelled')
  const rows = must(await query.order('created_at', { ascending: false }).limit(200))
  return rows.map(subscriptionFromRow)
}

async function hasAnySubscription(orgId: string, unitId: string | null): Promise<boolean> {
  const db = await sessionDb()
  let query = db.from('subscriptions').select('id').eq('org_id', orgId)
  if (unitId) query = query.eq('unit_id', unitId)
  const rows = must(await query.limit(1))
  return rows.length > 0
}

export async function loadSubscriptionsPage(rawParams: {
  status?: string
  q?: string
}): Promise<SubscriptionsPageData> {
  const ctx = await requireCapabilityPage('canManageSubscriptions')
  await requireOrgOffersPlans(ctx.membership.orgId)

  const filter: SubscriptionsFilter =
    rawParams.status === 'cancelled' || rawParams.status === 'open' ? rawParams.status : 'all'
  const canManage = ctx.membership.permissions.canManageSubscriptions
  const searchQuery = rawParams.q ?? ''

  const orgId = ctx.membership.orgId

  if (await isCapabilityLocked(orgId, 'plans.recurring')) {
    return {
      subscriptions: [],
      customers: {},
      canManage,
      filter,
      searchQuery,
      state: 'empty',
      locked: true,
    }
  }

  const { activeUnitId } = await resolveActiveUnit(ctx.membership)
  const statusSlice = await loadSubscriptionStatusSlice(orgId, activeUnitId, filter)

  const allCustomers = await listCustomersForOrg(orgId)
  const customers: Record<string, Customer> = Object.fromEntries(allCustomers.map((c) => [c.id, c]))

  const subscriptions = filterBySearch(statusSlice, searchQuery, (s) => [
    customers[s.customerId]?.name,
  ])

  const visibleCount = subscriptions.length
  let hasAnyData = visibleCount > 0
  if (!hasAnyData) {
    hasAnyData = await hasAnySubscription(orgId, activeUnitId)
  }
  const state = resolveListSurfaceState({ hasAnyData, visibleCount })

  return { subscriptions, customers, canManage, filter, searchQuery, state, locked: false }
}

export type SubscriptionDetailData =
  | {
      locked: false
      subscription: Subscription
      customer: Customer | null
      charges: Charge[]
      activePlans: SubscriptionPlan[]
      canManage: boolean
    }
  | { locked: true }

async function loadChargesForSubscription(
  orgId: string,
  subscriptionId: string,
): Promise<Charge[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('charges')
      .select('*')
      .eq('org_id', orgId)
      .eq('subscription_id', subscriptionId)
      .order('due_date', { ascending: false })
      .limit(50),
  )
  return rows.map(chargeFromRow)
}

export async function loadSubscriptionDetail(id: string): Promise<SubscriptionDetailData | null> {
  const ctx = await requireCapabilityPage('canManageSubscriptions')
  await requireOrgOffersPlans(ctx.membership.orgId)

  const orgId = ctx.membership.orgId

  if (await isCapabilityLocked(orgId, 'plans.recurring')) return { locked: true }

  const subscription = await getSubscriptionById(orgId, id)
  if (!subscription) return null
  const canManage = ctx.membership.permissions.canManageSubscriptions

  const [customer, charges, allPlans] = await Promise.all([
    getCustomerById(orgId, subscription.customerId),
    loadChargesForSubscription(orgId, id),
    canManage
      ? listSubscriptionPlansForUnit(orgId, subscription.unitId)
      : Promise.resolve<SubscriptionPlan[]>([]),
  ])

  const activePlans = allPlans.filter((p) => p.active && !p.archivedAt)

  return { locked: false, subscription, customer, charges, activePlans, canManage }
}
