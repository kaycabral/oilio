import type { SubscriptionStatus } from '@/domain'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import 'server-only'

const ERASURE_ACTOR = 'system:erasure'

const ACTIVE_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = ['active', 'past_due']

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
 * charges) and future scheduled appointments in `orgId`, set-based in SQL so
 * no Data API row cap can leave part of it behind.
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

  const db = await sessionDb()
  const session = await getSessionUser()
  if (session?.uid === userId) {
    const [subs] = must(await db.rpc('end_own_subscriptions', { p_org_id: orgId }))
    const cancelledAppointments = must(
      await db.rpc('cancel_own_future_appointments', { p_org_id: orgId }),
    )
    return {
      hadActiveSubscription: subs?.had_active ?? false,
      cancelledSubscriptions: subs?.cancelled_subscriptions ?? 0,
      cancelledCharges: subs?.cancelled_charges ?? 0,
      cancelledAppointments,
    }
  }

  const [row] = must(
    await db.rpc('erase_customer_cascade', {
      p_org_id: orgId,
      p_user_id: userId,
      ...(actor === ERASURE_ACTOR ? {} : { p_actor_uid: actor }),
    }),
  )
  return {
    hadActiveSubscription: row?.had_active ?? false,
    cancelledSubscriptions: row?.cancelled_subscriptions ?? 0,
    cancelledCharges: row?.cancelled_charges ?? 0,
    cancelledAppointments: row?.cancelled_appointments ?? 0,
  }
}
