import 'server-only'

import type { User } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { Json, TablesUpdate } from '@/shared/db/database.types'
import { userFromRow, userToRow } from '@/shared/db/mappers/user'
import { must, uniqueIds } from '@/shared/db/query'

/** @remarks
 * The global `users` table (one row per person, org-neutral). RLS lets the
 * session user read themselves and people sharing one of their orgs, and
 * insert/update only their own row.
 */
export async function putUser(user: User): Promise<void> {
  const db = await sessionDb()
  must(await db.from('users').upsert(userToRow(user), { onConflict: 'uid' }))
}

export async function getUserById(uid: string): Promise<User | null> {
  const db = await sessionDb()
  const row = must(await db.from('users').select('*').eq('uid', uid).maybeSingle())
  return row ? userFromRow(row) : null
}

export async function getUsersByIds(
  uids: readonly (string | null | undefined)[],
): Promise<Map<string, User>> {
  const unique = uniqueIds(uids)
  if (unique.length === 0) return new Map()
  const db = await sessionDb()
  const rows = must(await db.from('users').select('*').in('uid', unique))
  return new Map(rows.map((row) => [row.uid, userFromRow(row)] as const))
}

export async function findUserByMobile(mobile: string): Promise<User | null> {
  const db = await sessionDb()
  const row = must(await db.from('users').select('*').eq('mobile', mobile).limit(1).maybeSingle())
  return row ? userFromRow(row) : null
}

/** @remarks Updates columns of `uid`'s row; `false` when no visible row matched. */
export async function patchUser(
  uid: string,
  patch: TablesUpdate<'users'>,
  updatedAt: string,
): Promise<boolean> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('users')
      .update({ ...patch, updated_at: updatedAt })
      .eq('uid', uid)
      .select('uid'),
  )
  return rows.length > 0
}

function lastUnitIdsOf(value: Json): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, string> = {}
  for (const [orgId, unitId] of Object.entries(value)) {
    if (typeof unitId === 'string') out[orgId] = unitId
  }
  return out
}

export async function getLastUnitId(uid: string, orgId: string): Promise<string | null> {
  const db = await sessionDb()
  const row = must(await db.from('users').select('last_unit_ids').eq('uid', uid).maybeSingle())
  return row ? (lastUnitIdsOf(row.last_unit_ids)[orgId] ?? null) : null
}

export async function rememberLastUnit(uid: string, orgId: string, unitId: string): Promise<void> {
  const db = await sessionDb()
  const row = must(await db.from('users').select('last_unit_ids').eq('uid', uid).maybeSingle())
  if (!row) return
  must(
    await db
      .from('users')
      .update({ last_unit_ids: { ...lastUnitIdsOf(row.last_unit_ids), [orgId]: unitId } })
      .eq('uid', uid),
  )
}
