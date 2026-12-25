import {
  isActiveMembershipStatus,
  isActiveSubscriptionStatus,
  isFutureScheduledAppointment,
  type Appointment,
  type Subscription,
} from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow } from '@/shared/db/mappers/appointment'
import { subscriptionFromRow } from '@/shared/db/mappers/subscription'
import { must, readAllPages } from '@/shared/db/query'
import {
  countMemberOperationsWithUnit,
  getMemberOperationUserId,
} from '@/shared/org/member-operation-read'
import { getMembership } from '@/shared/org/membership'

async function readScheduledAppointments(
  orgId: string,
  column: 'member_operation_id' | 'customer_id' | 'unit_id',
  id: string,
): Promise<Appointment[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .eq(column, id)
      .in('status', ['scheduled', 'in_service'])
      .order('id')
      .range(from, to),
  )
  return rows.map(appointmentFromRow)
}

type SubscriptionFilter =
  | { readonly planId: string }
  | { readonly includedItemId: string }
  | { readonly customerId: string }

async function readSubscriptions(
  orgId: string,
  filter: SubscriptionFilter,
): Promise<Subscription[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db.from('subscriptions').select('*').eq('org_id', orgId)
    if ('planId' in filter) query = query.eq('plan->>planId', filter.planId)
    else if ('includedItemId' in filter) {
      query = query.contains('plan->includedItemIds', JSON.stringify([filter.includedItemId]))
    } else query = query.eq('customer_id', filter.customerId)
    return query.order('id').range(from, to)
  })
  return rows.map(subscriptionFromRow)
}

async function hasFutureScheduledAppointment(
  orgId: string,
  field: 'member_operation_id' | 'customer_id',
  id: string,
): Promise<boolean> {
  const appts = await readScheduledAppointments(orgId, field, id)
  return appts.some((data) => isFutureScheduledAppointment(data))
}

export type WithCanDelete<T> = T & { canDelete: boolean }

export async function attachCanDelete<T extends { id: string }>(
  rows: T[],
  hasActiveReference: (id: string) => Promise<boolean>,
): Promise<WithCanDelete<T>[]> {
  const flags = await Promise.all(rows.map((row) => hasActiveReference(row.id)))
  return rows.map((row, i) => ({ ...row, canDelete: !flags[i] }))
}

export async function planHasActiveReference(orgId: string, planId: string): Promise<boolean> {
  const subs = await readSubscriptions(orgId, { planId })
  return subs.some((s) => isActiveSubscriptionStatus(s.status))
}

export async function canDeletePlan(orgId: string, planId: string): Promise<boolean> {
  return !(await planHasActiveReference(orgId, planId))
}

export async function catalogItemHasActiveReference(
  orgId: string,
  catalogItemId: string,
): Promise<boolean> {
  const db = await sessionDb()
  const openRows = must(
    await db
      .from('orders')
      .select('id')
      .eq('org_id', orgId)
      .eq('status', 'open')
      .contains('items', JSON.stringify([{ refId: catalogItemId }]))
      .limit(1),
  )
  if (openRows.length > 0) return true

  const covering = await readSubscriptions(orgId, { includedItemId: catalogItemId })
  return covering.some((s) => isActiveSubscriptionStatus(s.status))
}

export async function canDeleteCatalogItem(orgId: string, catalogItemId: string): Promise<boolean> {
  return !(await catalogItemHasActiveReference(orgId, catalogItemId))
}

export async function unitHasActiveReference(orgId: string, unitId: string): Promise<boolean> {
  if ((await countMemberOperationsWithUnit(orgId, unitId)) > 0) return true

  const appts = await readScheduledAppointments(orgId, 'unit_id', unitId)
  return appts.some((data) => isFutureScheduledAppointment(data))
}

export async function canDeleteUnit(orgId: string, unitId: string): Promise<boolean> {
  return !(await unitHasActiveReference(orgId, unitId))
}

export async function memberOperationHasActiveReference(
  orgId: string,
  memberOperationId: string,
): Promise<boolean> {
  if (await hasFutureScheduledAppointment(orgId, 'member_operation_id', memberOperationId))
    return true

  const userId = await getMemberOperationUserId(orgId, memberOperationId)
  if (!userId) return false

  const member = await getMembership(orgId, userId)
  return member ? isActiveMembershipStatus(member.status) : false
}

export async function canDeleteMemberOperation(
  orgId: string,
  memberOperationId: string,
): Promise<boolean> {
  return !(await memberOperationHasActiveReference(orgId, memberOperationId))
}

export async function customerHasOpenComanda(orgId: string, customerId: string): Promise<boolean> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('orders')
      .select('id')
      .eq('org_id', orgId)
      .eq('customer_id', customerId)
      .eq('status', 'open')
      .limit(1),
  )
  return rows.length > 0
}

export async function canDeleteCustomer(orgId: string, customerId: string): Promise<boolean> {
  return !(await customerHasOpenComanda(orgId, customerId))
}

export type CustomerDeletionImpact = {
  openComandas: number
  activeSubscription: { planName: string; periodEndAt: string } | null
  futureAppointments: number
  hasFootprint: boolean
}

export async function getCustomerDeletionImpact(
  orgId: string,
  customerId: string,
): Promise<CustomerDeletionImpact> {
  const db = await sessionDb()
  const [openOrders, anyOrder] = await Promise.all([
    db
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', orgId)
      .eq('customer_id', customerId)
      .eq('status', 'open'),
    db.from('orders').select('id').eq('org_id', orgId).eq('customer_id', customerId).limit(1),
  ])
  if (openOrders.error) throw openOrders.error
  const openComandas = openOrders.count ?? 0

  const subs = await readSubscriptions(orgId, { customerId })
  const activeSub = subs.find((s) => isActiveSubscriptionStatus(s.status))
  const activeSubscription = activeSub
    ? { planName: activeSub.plan.name, periodEndAt: activeSub.currentPeriod.endAt }
    : null

  const scheduledAppts = await readScheduledAppointments(orgId, 'customer_id', customerId)
  const futureAppointments = scheduledAppts.filter((data) =>
    isFutureScheduledAppointment(data),
  ).length

  let hasFootprint = must(anyOrder).length > 0 || subs.length > 0 || scheduledAppts.length > 0
  if (!hasFootprint) {
    const anyAppt = must(
      await db
        .from('appointments')
        .select('id')
        .eq('org_id', orgId)
        .eq('customer_id', customerId)
        .limit(1),
    )
    hasFootprint = anyAppt.length > 0
  }

  return { openComandas, activeSubscription, futureAppointments, hasFootprint }
}
