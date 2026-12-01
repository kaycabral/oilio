import 'server-only'

import type { Database } from '@/shared/db/database.types'
import { supabasePublicConfig } from '@cbrl/supabase'
import { createSupabaseServerClient } from '@cbrl/supabase/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { connection } from 'next/server'

/** @remarks
 * Server-side Supabase Data API clients (ADR 0021).
 *
 * The app holds no database credential: queries run as `anon` or as the
 * signed-in user, and RLS (`supabase/migrations/*_access.sql`) decides the
 * rows from the verified JWT. App code never sets GUCs. Trusted jobs without a
 * user use `serviceDb()` from `@/shared/db/service` instead.
 */
export type OilioClient = SupabaseClient<Database>

let anonymous: OilioClient | undefined

function anonClient(): OilioClient {
  if (anonymous) return anonymous
  const config = supabasePublicConfig()
  if (!config) throw new Error('Supabase is not configured')
  anonymous = createClient<Database>(config.url, config.key, {
    accessToken: () => Promise.resolve(null),
  })
  return anonymous
}

/** @remarks
 * Anonymous client: no cookies and no session, so reads are the same for
 * every visitor (public org profile, visible units and catalog). Awaits
 * `connection()` so the read is per request, never part of a prerender.
 */
export async function anonDb(): Promise<OilioClient> {
  await connection()
  return anonClient()
}

/** @remarks
 * The client of the signed-in user of this request (cookies). Every read and
 * write through it is checked by RLS as that user.
 */
export async function sessionDb(): Promise<OilioClient> {
  const db = await createSupabaseServerClient<Database>()
  if (!db) throw new Error('Supabase is not configured')
  return db
}
