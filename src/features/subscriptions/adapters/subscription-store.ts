import 'server-only'

import type { Charge, Subscription } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { chargeFromRow, chargeToRow } from '@/shared/db/mappers/charge'
import { toJsonOrNull } from '@/shared/db/mappers/json'
import { subscriptionFromRow, subscriptionToRow } from '@/shared/db/mappers/subscription'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'

export type WriteOutcome = { ok: true } | { ok: false; error: string }

/** @remarks Runs a write, turning a database error into the canonical safe message. */
export async function attemptWrite(write: () => Promise<unknown>): Promise<WriteOutcome> {
  try {
    await write()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

export async function getSubscriptionById(orgId: string, id: string): Promise<Subscription | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('subscriptions').select('*').eq('org_id', orgId).eq('id', id).maybeSingle(),
  )
  return row ? subscriptionFromRow(row) : null
}

export async function getChargeById(orgId: string, id: string): Promise<Charge | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('charges').select('*').eq('org_id', orgId).eq('id', id).maybeSingle(),
  )
  return row ? chargeFromRow(row) : null
}

/** @remarks Updates one subscription row; throws when no visible row matched. */
export async function updateSubscription(
  orgId: string,
  id: string,
  patch: TablesUpdate<'subscriptions'>,
): Promise<void> {
  const db = await sessionDb()
  const rows = must(
    await db.from('subscriptions').update(patch).eq('org_id', orgId).eq('id', id).select('id'),
  )
  if (rows.length === 0) throw new Error('subscription not found')
}

export async function deleteSubscriptionRow(orgId: string, id: string): Promise<void> {
  const db = await sessionDb()
  must(await db.from('subscriptions').delete().eq('org_id', orgId).eq('id', id))
}

export type SubscriptionTransition = {
  orgId: string
  subscriptionId: string
  subscriptionPatch: TablesUpdate<'subscriptions'> | null
  newSubscription?: Subscription
  charge?: { id: string; patch: TablesUpdate<'charges'> }
  newCharge?: Charge
  expected?: { chargeUpdatedAt?: string; subscriptionUpdatedAt?: string }
}

export type TransitionOutcome = WriteOutcome | { readonly ok: false; readonly stale: true }

/** @remarks Like `attemptWrite`, but tells a write refused because the charge or the subscription changed since it was read (`stale_write`), so the caller can decide again from fresh data. */
export async function attemptTransition(t: SubscriptionTransition): Promise<TransitionOutcome> {
  try {
    await applySubscriptionTransition(t)
    return { ok: true }
  } catch (err) {
    if (err instanceof Error && err.message.includes('stale_write'))
      return { ok: false, stale: true }
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

const STALE_RETRIES = 3

export async function retryWhileStale<T>(once: () => Promise<T | 'stale'>, gaveUp: T): Promise<T> {
  for (let attempt = 0; attempt < STALE_RETRIES; attempt++) {
    const result = await once()
    if (result !== 'stale') return result
  }
  return gaveUp
}

/** @remarks
 * Writes a subscription change together with its charge change (or the charge
 * it creates) in one transaction (`apply_subscription_transition`), so a
 * failure never leaves a paid charge on an overdue subscription.
 */
export async function applySubscriptionTransition(t: SubscriptionTransition): Promise<void> {
  const db = await sessionDb()
  must(
    await db.rpc('apply_subscription_transition', {
      p_org_id: t.orgId,
      p_subscription_id: t.subscriptionId,
      p_subscription_patch: toJsonOrNull(t.subscriptionPatch),
      p_new_subscription: toJsonOrNull(
        t.newSubscription ? subscriptionToRow(t.newSubscription) : undefined,
      ),
      p_charge_id: t.charge?.id,
      p_charge_patch: toJsonOrNull(t.charge?.patch),
      p_new_charge: toJsonOrNull(t.newCharge ? chargeToRow(t.newCharge) : undefined),
      p_charge_expected_at: t.expected?.chargeUpdatedAt,
      p_subscription_expected_at: t.expected?.subscriptionUpdatedAt,
    }),
  )
}
