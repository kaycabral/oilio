import type { Database } from '@/shared/db/database.types'
import { must } from '@/shared/db/query'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { Schema } from 'effect'
import { e2eSupabase } from './app-env'

export type AdminDb = SupabaseClient<Database>

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])

let cached: AdminDb | undefined

/** @remarks
 * Service-role Data API client for fixtures. It bypasses RLS, so it refuses
 * any API URL that is not the local Supabase stack.
 */
export function adminDb(): AdminDb {
  if (cached) return cached
  const { apiUrl, secretKey } = e2eSupabase()
  const host = new URL(apiUrl).hostname
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`E2E fixtures only run against the local Supabase stack, got ${host}`)
  }
  cached = createClient<Database>(apiUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  return cached
}

/** @remarks A user-scoped client signed in with email/password, for SQL functions that read `auth.uid()`. */
export async function userDb(email: string, password: string): Promise<AdminDb> {
  const { apiUrl } = e2eSupabase()
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!publishableKey) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set')
  const client = createClient<Database>(apiUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

export type RowRef = { orgId: string; id: string }

export function rowRef(orgId: string, id: string): RowRef {
  return { orgId, id }
}

export type TableName = keyof Database['public']['Tables']

const decodeRows = Schema.decodeUnknownSync(
  Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
)

/** @remarks Rows of `table` where every `match` column equals its value, as plain records. */
export async function selectRows(
  table: TableName,
  match: Record<string, string | number | boolean | null>,
): Promise<Record<string, unknown>[]> {
  const untyped: SupabaseClient = adminDb()
  let query = untyped.from(table).select('*')
  for (const [column, value] of Object.entries(match)) {
    query = value === null ? query.is(column, null) : query.eq(column, value)
  }
  const data: unknown = must(await query)
  return [...decodeRows(data)]
}

/** @remarks Updates the rows of `table` matching `match` with `patch`; returns how many changed. */
export async function updateRows(
  table: TableName,
  match: Record<string, string | number | boolean>,
  patch: Record<string, unknown>,
): Promise<number> {
  const untyped: SupabaseClient = adminDb()
  let query = untyped.from(table).update(patch)
  for (const [column, value] of Object.entries(match)) query = query.eq(column, value)
  const data: unknown = must(await query.select('*'))
  return decodeRows(data).length
}
