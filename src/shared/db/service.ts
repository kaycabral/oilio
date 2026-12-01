import 'server-only'

import type { OilioClient } from '@/shared/db/client'
import type { Database } from '@/shared/db/database.types'
import { requireEnv } from '@cbrl/env'
import { supabasePublicConfig } from '@cbrl/supabase'
import { createClient } from '@supabase/supabase-js'

let service: OilioClient | undefined

/** @remarks
 * Service-role Data API client for trusted server jobs that have no user:
 * cron routes and the Stripe webhook. It bypasses RLS, so it may only be
 * imported from route handlers under `src/app/api/**`; anything reachable
 * from a page, a server action or a feature must use `sessionDb()`/`anonDb()`
 * from `@/shared/db/client`.
 */
export function serviceDb(): OilioClient {
  if (service) return service
  const config = supabasePublicConfig()
  if (!config) throw new Error('Supabase is not configured')
  service = createClient<Database>(config.url, requireEnv('SUPABASE_SECRET_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  return service
}
