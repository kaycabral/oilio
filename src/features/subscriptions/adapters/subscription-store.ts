import 'server-only'

import type { Charge, Subscription } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { chargeFromRow, chargeToRow } from '@/shared/db/mappers/charge'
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

export async function insertSubscription(subscription: Subscription): Promise<void> {
  const db = await sessionDb()
  must(await db.from('subscriptions').insert(subscriptionToRow(subscription)))
}

export async function insertCharge(charge: Charge): Promise<void> {
  const db = await sessionDb()
  must(await db.from('charges').insert(chargeToRow(charge)))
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

/** @remarks Updates one charge row; throws when no visible row matched. */
export async function updateCharge(
  orgId: string,
  id: string,
  patch: TablesUpdate<'charges'>,
): Promise<void> {
  const db = await sessionDb()
  const rows = must(
    await db.from('charges').update(patch).eq('org_id', orgId).eq('id', id).select('id'),
  )
  if (rows.length === 0) throw new Error('charge not found')
}

export async function deleteSubscriptionRow(orgId: string, id: string): Promise<void> {
  const db = await sessionDb()
  must(await db.from('subscriptions').delete().eq('org_id', orgId).eq('id', id))
}
