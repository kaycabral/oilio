import { readLocalSupabase as readLocalStack } from '@cbrl/supabase/local'

export type LocalSupabase = {
  apiUrl: string
  publishableKey: string
  secretKey: string
  ownerDbUrl: string
}

/**
 * URL, keys and the `postgres` owner database URL of the LOCAL Supabase stack.
 * The app itself never connects to Postgres: it goes through the Data API.
 */
export function readLocalSupabase(): LocalSupabase {
  const local = readLocalStack()
  return {
    apiUrl: local.apiUrl,
    publishableKey: local.publishableKey,
    secretKey: local.secretKey,
    ownerDbUrl: local.dbUrl,
  }
}
