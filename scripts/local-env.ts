import { findSupabaseAppDir, writeEnvLocal } from '@cbrl/supabase/local'
import path from 'node:path'

import { readLocalSupabase } from './local-supabase'

/**
 * Write the LOCAL Supabase stack values into `.env.local` (created from
 * `.env.example` when missing), keeping every other line untouched. Run after
 * `pnpm db:start`. The app reaches the database only through the Data API, so RLS
 * binds in dev exactly as in production.
 */
const appDir = findSupabaseAppDir()
const local = readLocalSupabase()
const target = writeEnvLocal(
  {
    NEXT_PUBLIC_SUPABASE_URL: local.apiUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
    SUPABASE_SECRET_KEY: local.secretKey,
  },
  { appDir },
)
console.log(`Local Supabase values written to ${path.relative(appDir, target)}`)
