// Service-role Data API client for the dev seed. It bypasses RLS, so it is
// hard-guarded to the LOCAL Supabase stack: the seed writes state rows directly
// (ADR 0022 — the tables are the source of truth), through the same row mappers
// the app uses (`@/shared/db/mappers/*`), so every row stays typed.

import type { User } from '@/domain'
import type { Database } from '@/shared/db/database.types'
import { userToRow } from '@/shared/db/mappers/user'
import { must } from '@/shared/db/query'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { readLocalSupabase } from '../local-supabase'

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

let client: SupabaseClient<Database> | undefined

export function seedDb(): SupabaseClient<Database> {
  if (client) return client
  const local = readLocalSupabase()
  const host = new URL(local.apiUrl).hostname
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`Refusing to seed a non-local Supabase (host: ${host}).`)
  }
  client = createClient<Database>(local.apiUrl, local.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  return client
}

export async function putUser(user: User): Promise<void> {
  must(await seedDb().from('users').upsert(userToRow(user), { onConflict: 'uid' }))
}

export async function patchUserOrg(uid: string, orgId: string, now: string): Promise<void> {
  must(
    await seedDb().from('users').update({ current_org_id: orgId, updated_at: now }).eq('uid', uid),
  )
}

// The membership behind a member operation (`member_operations.member_id`):
// appointments and agenda blocks carry it denormalized.
export async function memberIdOf(
  orgId: string,
  memberOperationId: string | null,
): Promise<string | null> {
  if (memberOperationId === null) return null
  const row = must(
    await seedDb()
      .from('member_operations')
      .select('member_id')
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .maybeSingle(),
  )
  return row?.member_id ?? null
}
