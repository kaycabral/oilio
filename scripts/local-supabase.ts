import { readLocalSupabase as readLocalStack } from '@cbrl/supabase/local'

export type LocalSupabase = {
  apiUrl: string
  publishableKey: string
  secretKey: string
}

/**
 * URL and keys of the LOCAL Supabase stack. Nothing connects to Postgres
 * directly: the app, the seed and the E2E fixtures go through the Data API.
 */
export function readLocalSupabase(): LocalSupabase {
  const local = readLocalStack()
  return {
    apiUrl: local.apiUrl,
    publishableKey: local.publishableKey,
    secretKey: local.secretKey,
  }
}
