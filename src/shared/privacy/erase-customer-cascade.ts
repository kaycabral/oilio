import type { SubscriptionStatus } from '@/domain'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow, appointmentToRow } from '@/shared/db/mappers/appointment'
import { chargeFromRow, chargeToRow } from '@/shared/db/mappers/charge'
import { subscriptionFromRow, subscriptionToRow } from '@/shared/db/mappers/subscription'
import { must } from '@/shared/db/query'
import 'server-only'

const ERASURE_ACTOR = 'system:erasure'

const ACTIVE_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = ['active', 'past_due']

const PENDING_CHARGE_STATUSES = new Set(['scheduled', 'recovering'])

export type EraseCustomerCascadeResult = {
  hadActiveSubscription: boolean
  cancelledSubscriptions: number
  cancelledCharges: number
  cancelledAppointments: number
}

export async function hasActiveSubscriptionInOrg(orgId: string, userId: string): Promise<boolean> {
  if (!userId) return false
  const db = await sessionDb()
  const rows = must(
    await db
      .from('subscriptions')
      .select('id')
      .eq('org_id', orgId)
      .eq('customer_user_id', userId)
      .in('status', [...ACTIVE_SUBSCRIPTION_STATUSES])
      .limit(1),
  )
  return rows.length > 0
}

/**
 * @remarks Cancels the subject's active subscriptions (and their pending
 * charges) and future scheduled appointments in `orgId`. Plain state updates:
 * the rows are the source of truth.
 */
export async function eraseCustomerCascadeInOrg(
  orgId: string,
  userId: string,
  actor: string = ERASURE_ACTOR,
): Promise<EraseCustomerCascadeResult> {
  if (!userId) {
    return {
      hadActiveSubscription: false,
      cancelledSubscriptions: 0,
      cancelledCharges: 0,
      cancelledAppointments: 0,
    }
  }

  const session = await getSessionUser()
  const selfErasure = session?.uid === userId
  const subResult = selfErasure
    ? await endOwnSubscriptions(orgId)
    : await cancelActiveSubscriptions(orgId, userId, actor)
  const cancelledAppointments = await cancelFutureAppointments(orgId, userId, selfErasure)

  return {
    hadActiveSubscription: subResult.hadActive,
    cancelledSubscriptions: subResult.cancelledSubscriptions,
    cancelledCharges: subResult.cancelledCharges,
    cancelledAppointments,
  }
}

async function endOwnSubscriptions(
  orgId: string,
): Promise<{ hadActive: boolean; cancelledSubscriptions: number; cancelledCharges: number }> {
  const db = await sessionDb()
  const [row] = must(await db.rpc('end_own_subscriptions', { p_org_id: orgId }))
  return {
    hadActive: row?.had_active ?? false,
    cancelledSubscriptions: row?.cancelled_subscriptions ?? 0,
    cancelledCharges: row?.cancelled_charges ?? 0,
  }
}

async function cancelActiveSubscriptions(
  orgId: string,
  userId: string,
  actor: string,
): Promise<{ hadActive: boolean; cancelledSubscriptions: number; cancelledCharges: number }> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('subscriptions')
      .select('*')
      .eq('org_id', orgId)
      .eq('customer_user_id', userId)
      .in('status', [...ACTIVE_SUBSCRIPTION_STATUSES]),
  )

  let cancelledSubscriptions = 0
  let cancelledCharges = 0
  for (const row of rows) {
    const sub = subscriptionFromRow(row)
    const now = new Date().toISOString()
    must(
      await db
        .from('subscriptions')
        .update(
          subscriptionToRow({
            ...sub,
            status: 'cancelled',
            cancelAtPeriodEnd: false,
            cancelledAt: now,
            nextChargeDate: null,
            updatedAt: now,
          }),
        )
        .eq('org_id', orgId)
        .eq('id', row.id),
    )
    cancelledSubscriptions += 1
    cancelledCharges += await cancelPendingCharges(orgId, row.id, actor)
  }

  return { hadActive: rows.length > 0, cancelledSubscriptions, cancelledCharges }
}

async function cancelPendingCharges(
  orgId: string,
  subscriptionId: string,
  actor: string,
): Promise<number> {
  const db = await sessionDb()
  const rows = must(
    await db.from('charges').select('*').eq('org_id', orgId).eq('subscription_id', subscriptionId),
  )

  let cancelled = 0
  for (const row of rows) {
    const charge = chargeFromRow(row)
    if (!PENDING_CHARGE_STATUSES.has(charge.status)) continue
    const now = new Date().toISOString()
    must(
      await db
        .from('charges')
        .update(
          chargeToRow({
            ...charge,
            status: 'cancelled',
            lastActorUid: actor === ERASURE_ACTOR ? null : actor,
            updatedAt: now,
          }),
        )
        .eq('org_id', orgId)
        .eq('id', row.id),
    )
    cancelled += 1
  }
  return cancelled
}

async function cancelFutureAppointments(
  orgId: string,
  userId: string,
  selfErasure: boolean,
): Promise<number> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .eq('customer_user_id', userId)
      .in('status', ['scheduled', 'in_service']),
  )

  const nowMs = Date.now()
  let cancelled = 0
  for (const row of rows) {
    const appt = appointmentFromRow(row)
    const startMs = new Date(appt.startAt).getTime()
    if (startMs <= nowMs) continue
    if (selfErasure) {
      const done = must(
        await db.rpc('cancel_own_appointment', {
          p_org_id: orgId,
          p_appointment_id: row.id,
          p_cancelled_by: 'system',
        }),
      )
      if (done) cancelled += 1
      continue
    }
    const now = new Date().toISOString()
    must(
      await db
        .from('appointments')
        .update(
          appointmentToRow(
            {
              ...appt,
              status: 'cancelled',
              cancelledAt: now,
              cancelledBy: 'system',
              cancelledNoticeMinutes: Math.max(0, Math.round((startMs - nowMs) / 60000)),
              updatedAt: now,
            },
            row.member_id,
          ),
        )
        .eq('org_id', orgId)
        .eq('id', row.id),
    )
    cancelled += 1
  }
  return cancelled
}
