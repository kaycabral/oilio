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

const IN_FILTER_CHUNK = 100

/** @remarks Splits ids for `.in()` filters: PostgREST puts them in the URL, which has a length limit. */
export function chunkIds(ids: readonly string[], size: number = IN_FILTER_CHUNK): string[][] {
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size))
  return chunks
}

/** @remarks Rows per page of `readAllPages`: the Data API (`max_rows`) caps every response at 1000. */
export const DATA_API_PAGE = 1000

/**
 * @remarks Every row of an unbounded read, fetched in pages with `.range()` so
 * the Data API row cap never truncates it. The query must have a stable total
 * order (end it with a unique column, such as `id`).
 */
export async function readAllPages<T>(
  page: (from: number, to: number) => PromiseLike<PostgrestSingleResponse<T[]>>,
  size: number = DATA_API_PAGE,
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += size) {
    const data = must(await page(from, from + size - 1))
    rows.push(...data)
    if (data.length < size) return rows
  }
}
