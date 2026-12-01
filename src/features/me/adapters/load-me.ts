import {
  type Appointment,
  type CatalogItem,
  DEFAULT_UNIT_TIMEZONE,
  type MemberOperation,
  type Order,
  type Org,
  type StoredUnit,
  type Subscription,
  canCustomerCancelAppointment,
  canCustomerCancelSubscription,
  normalizeCancellationPolicy,
} from '@/domain'
import { appointmentPriceLabel } from '@/features/me/core/appointment-price'
import { describeCancelReason } from '@/features/me/core/cancel-notice'
import type { AppointmentRowData } from '@/features/me/ui/AppointmentActions'
import type { SubscriptionRowData } from '@/features/me/ui/SubscriptionRow'
import { loadClosedOrdersByAppointmentForOrg } from '@/features/orders/adapters/order-financial-read'
import { getSessionUser } from '@/shared/auth/session'
import { listCatalogItems } from '@/shared/db/catalog-item-read'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow } from '@/shared/db/mappers/appointment'
import { subscriptionFromRow } from '@/shared/db/mappers/subscription'
import { must } from '@/shared/db/query'
import { listLinkedOrgIds } from '@/shared/identity/org-links'
import { listMemberOperationsForOrg } from '@/shared/org/member-operation-read'
import { getOrg } from '@/shared/org/org'
import { listStoredUnitsForOrg } from '@/shared/org/unit-read'
import { redirect } from 'next/navigation'
import 'server-only'

export type MyAppointmentsPageData = {
  upcoming: AppointmentRowData[]
  past: AppointmentRowData[]
}

async function loadAppointmentsAcrossOrgs(userId: string): Promise<Appointment[]> {
  const orgIds = await listLinkedOrgIds(userId)
  if (orgIds.length === 0) return []
  const db = await sessionDb()
  const rows = must(
    await db
      .from('appointments')
      .select('*')
      .in('org_id', orgIds)
      .eq('customer_user_id', userId)
      .order('start_at', { ascending: false }),
  )
  return rows.map(appointmentFromRow)
}

function buildAppointmentRow(
  a: Appointment,
  ctx: {
    orgSlug: string
    service: CatalogItem | undefined
    memberOperation: MemberOperation | undefined
    unit: StoredUnit | undefined
    closedOrder: Order | null
  },
): AppointmentRowData {
  const { unit } = ctx
  const livePolicy =
    unit?.agenda.mode === 'appointment' ? unit.agenda.cancellationPolicy : undefined
  const policy = a.cancellationPolicySnapshot
    ? normalizeCancellationPolicy(a.cancellationPolicySnapshot)
    : normalizeCancellationPolicy(livePolicy)
  const timeZone = unit?.timezone ?? DEFAULT_UNIT_TIMEZONE
  const startAtLabel = new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(a.startAt))
  const endAtLabel = new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(a.endAt))
  const priceLabel = appointmentPriceLabel({
    servicePriceCentsSnapshot: a.servicePriceCentsSnapshot,
    closedOrder: ctx.closedOrder,
  })

  const check = canCustomerCancelAppointment(a, policy)
  const cancelReason = check.ok ? null : describeCancelReason(check, policy)

  const agenda = unit?.agenda
  const reschedule =
    agenda?.mode === 'appointment'
      ? {
          slotMinutes: agenda.slotMinutes,
          businessHours: agenda.businessHours,
          timezone: timeZone,
          durationMinutes: a.serviceDurationMinutesSnapshot,
        }
      : null

  return {
    orgId: a.orgId,
    orgSlug: ctx.orgSlug,
    unitSlug: unit?.slug ?? null,
    appointmentId: a.id,
    serviceName: ctx.service?.name ?? 'Serviço',
    memberOperationName: ctx.memberOperation?.name ?? '—',
    unitName: unit?.name ?? '—',
    startAtLabel,
    endAtLabel,
    priceLabel,
    status: a.status,
    canCancel: check.ok,
    cancelReason,
    cancellationPolicy: policy,
    reschedule,
  }
}

export async function loadMyAppointmentsPage(): Promise<MyAppointmentsPageData> {
  const session = await getSessionUser()
  if (!session) {
    redirect(`/login?next=${encodeURIComponent('/me/appointments')}`)
  }

  const appointments = await loadAppointmentsAcrossOrgs(session.uid)

  const orgIds = Array.from(new Set(appointments.map((a) => a.orgId)))
  const orgs = new Map<string, Org>()
  const services = new Map<string, CatalogItem>()
  const memberOperations = new Map<string, MemberOperation>()
  const units = new Map<string, StoredUnit>()
  const closedOrders = new Map<string, Order>()

  await Promise.all(
    orgIds.map(async (tid) => {
      const [org, catalogItems, enrichedPros, storedUnits, ordersByAppointment] = await Promise.all(
        [
          getOrg(tid),
          listCatalogItems(tid),
          listMemberOperationsForOrg(tid),
          listStoredUnitsForOrg(tid),
          loadClosedOrdersByAppointmentForOrg(tid),
        ],
      )
      if (org) orgs.set(tid, org)
      for (const item of catalogItems) services.set(`${tid}:${item.id}`, item)
      for (const p of enrichedPros) memberOperations.set(`${tid}:${p.id}`, p)
      for (const u of storedUnits) units.set(`${tid}:${u.id}`, u)
      for (const [appointmentId, order] of ordersByAppointment)
        closedOrders.set(`${tid}:${appointmentId}`, order)
    }),
  )

  const upcoming: AppointmentRowData[] = []
  const past: AppointmentRowData[] = []

  for (const a of appointments) {
    const org = orgs.get(a.orgId)
    if (!org) continue
    const row = buildAppointmentRow(a, {
      orgSlug: org.slug,
      service: services.get(`${a.orgId}:${a.serviceId}`),
      memberOperation: memberOperations.get(`${a.orgId}:${a.memberOperationId}`),
      unit: units.get(`${a.orgId}:${a.unitId}`),
      closedOrder: closedOrders.get(`${a.orgId}:${a.id}`) ?? null,
    })
    if (a.status === 'scheduled' && new Date(a.startAt).getTime() > Date.now()) {
      upcoming.push(row)
    } else {
      past.push(row)
    }
  }

  upcoming.reverse()

  return { upcoming, past }
}

export type MySubscriptionsPageData =
  { empty: true } | { empty: false; rows: SubscriptionRowData[] }

async function loadSubscriptionsAcrossOrgs(userId: string): Promise<Subscription[]> {
  const orgIds = await listLinkedOrgIds(userId)
  if (orgIds.length === 0) return []
  const db = await sessionDb()
  const rows = must(
    await db.from('subscriptions').select('*').in('org_id', orgIds).eq('customer_user_id', userId),
  )
  return rows.map(subscriptionFromRow)
}

export async function loadMySubscriptionsPage(): Promise<MySubscriptionsPageData> {
  const session = await getSessionUser()
  if (!session) redirect('/login')

  const subscriptions = await loadSubscriptionsAcrossOrgs(session.uid)

  if (subscriptions.length === 0) return { empty: true }

  const orgIds = Array.from(new Set(subscriptions.map((s) => s.orgId)))
  const orgsById = new Map<string, Org>()
  await Promise.all(
    orgIds.map(async (tid) => {
      const org = await getOrg(tid)
      if (org) orgsById.set(tid, org)
    }),
  )

  const rows: SubscriptionRowData[] = subscriptions.map((subscription) => {
    const org = orgsById.get(subscription.orgId)
    const decision = canCustomerCancelSubscription(subscription, session.uid)
    return {
      subscription,
      orgName: org?.name ?? 'Estabelecimento',
      canCancel: decision.canCancel,
      cantCancelReason: decision.canCancel ? null : decision.reason,
    }
  })

  return { empty: false, rows }
}
