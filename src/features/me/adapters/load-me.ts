import {
  type Appointment,
  canCustomerCancelAppointment,
  canCustomerCancelSubscription,
  DEFAULT_UNIT_TIMEZONE,
  normalizeCancellationPolicy,
  type Order,
  OrderItem,
  type Subscription,
} from '@/domain'
import {
  loadOwnAppointmentContexts,
  type OwnAppointmentContext,
  type OwnAppointmentUnit,
  ownAppointmentUnit,
} from '@/features/me/adapters/own-appointment-context'
import { appointmentPriceLabel } from '@/features/me/core/appointment-price'
import { describeCancelReason } from '@/features/me/core/cancel-notice'
import type { AppointmentRowData } from '@/features/me/ui/AppointmentActions'
import type { SubscriptionRowData } from '@/features/me/ui/SubscriptionRow'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow } from '@/shared/db/mappers/appointment'
import { subscriptionFromRow } from '@/shared/db/mappers/subscription'
import { getPublicOrgNamesByIds } from '@/shared/db/public-org'
import { readAllPages } from '@/shared/db/query'
import { listLinkedOrgIds } from '@/shared/identity/org-links'
import { redirect } from 'next/navigation'
import 'server-only'
import { z } from 'zod'

type AppointmentUnit = OwnAppointmentUnit

const decodeOrderItems = (value: unknown) => z.array(OrderItem).parse(value)

function closedOrderFromContext(
  c: OwnAppointmentContext,
): Pick<Order, 'items' | 'discountCents'> | null {
  if (c.order_items === null) return null
  return { items: [...decodeOrderItems(c.order_items)], discountCents: c.order_discount_cents ?? 0 }
}

export type MyAppointmentsPageData = {
  upcoming: AppointmentRowData[]
  past: AppointmentRowData[]
}

async function loadAppointmentsAcrossOrgs(userId: string): Promise<Appointment[]> {
  const orgIds = await listLinkedOrgIds(userId)
  if (orgIds.length === 0) return []
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('appointments')
      .select('*')
      .in('org_id', orgIds)
      .eq('customer_user_id', userId)
      .order('start_at', { ascending: false })
      .order('id')
      .range(from, to),
  )
  return rows.map(appointmentFromRow)
}

function buildAppointmentRow(
  a: Appointment,
  ctx: {
    orgSlug: string
    serviceName: string | null
    professionalName: string | null
    unit: AppointmentUnit | null
    closedOrder: Pick<Order, 'items' | 'discountCents'> | null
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
    serviceName: ctx.serviceName ?? 'Serviço',
    memberOperationName: ctx.professionalName ?? '—',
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
  const contexts = await loadOwnAppointmentContexts()

  const upcoming: AppointmentRowData[] = []
  const past: AppointmentRowData[] = []

  for (const a of appointments) {
    const context = contexts.get(a.id)
    if (!context) continue
    const row = buildAppointmentRow(a, {
      orgSlug: context.org_slug,
      serviceName: context.service_name,
      professionalName: context.professional_name,
      unit: ownAppointmentUnit(context),
      closedOrder: closedOrderFromContext(context),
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
  const rows = await readAllPages((from, to) =>
    db
      .from('subscriptions')
      .select('*')
      .in('org_id', orgIds)
      .eq('customer_user_id', userId)
      .order('org_id')
      .order('id')
      .range(from, to),
  )
  return rows.map(subscriptionFromRow)
}

export async function loadMySubscriptionsPage(): Promise<MySubscriptionsPageData> {
  const session = await getSessionUser()
  if (!session) redirect('/login')

  const subscriptions = await loadSubscriptionsAcrossOrgs(session.uid)

  if (subscriptions.length === 0) return { empty: true }

  const orgNames = await getPublicOrgNamesByIds(
    Array.from(new Set(subscriptions.map((s) => s.orgId))),
  )

  const rows: SubscriptionRowData[] = subscriptions.map((subscription) => {
    const decision = canCustomerCancelSubscription(subscription, session.uid)
    return {
      subscription,
      orgName: orgNames.get(subscription.orgId) ?? 'Estabelecimento',
      canCancel: decision.canCancel,
      cantCancelReason: decision.canCancel ? null : decision.reason,
    }
  })

  return { empty: false, rows }
}
