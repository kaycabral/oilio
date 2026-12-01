import type { PostgrestSingleResponse } from '@supabase/supabase-js'

/** @remarks The data of a Data API response, throwing its error (the raw PostgREST error, SQLSTATE in `code`). */
export function must<T>(response: PostgrestSingleResponse<T>): T {
  if (response.error) throw response.error
  return response.data
}

/** @remarks Unique, non-empty ids, ready for an `.in()` filter. */
export function uniqueIds(ids: readonly (string | null | undefined)[]): string[] {
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0))]
}
