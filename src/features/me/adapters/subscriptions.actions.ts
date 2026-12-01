'use server'

import {
  CUSTOMER_CANCEL_REASON_MESSAGES,
  type Subscription,
  canCustomerCancelSubscription,
} from '@/domain'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { subscriptionFromRow } from '@/shared/db/mappers/subscription'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'

export type SelfCancelResult = { ok: true } | { ok: false; error: string }

async function loadSubscriptionById(
  orgId: string,
  subscriptionId: string,
): Promise<Subscription | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('subscriptions')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', subscriptionId)
      .maybeSingle(),
  )
  return row ? subscriptionFromRow(row) : null
}

export async function cancelOwnSubscription(input: {
  orgId: string
  subscriptionId: string
}): Promise<SelfCancelResult> {
  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Sessão expirada — entre de novo.' }

  const subscription = await loadSubscriptionById(input.orgId, input.subscriptionId)
  if (!subscription) return { ok: false, error: 'Assinatura não encontrada.' }

  const decision = canCustomerCancelSubscription(subscription, session.uid)
  if (!decision.canCancel) {
    return { ok: false, error: CUSTOMER_CANCEL_REASON_MESSAGES[decision.reason] }
  }

  try {
    const db = await sessionDb()
    const cancelled = must(
      await db.rpc('cancel_own_subscription', {
        p_org_id: input.orgId,
        p_subscription_id: input.subscriptionId,
      }),
    )
    if (!cancelled) return { ok: false, error: CUSTOMER_CANCEL_REASON_MESSAGES.already_cancelled }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }

  return { ok: true }
}
