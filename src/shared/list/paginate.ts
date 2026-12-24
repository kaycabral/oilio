export const LIST_PAGE_SIZE = 10

export type Paginated<T> = {
  pageItems: T[]
  page: number
  pageCount: number
}

export function parsePage(raw: string | undefined): number {
  const page = Number(raw)
  return Number.isInteger(page) && page > 0 ? page : 1
}

/** @remarks Out-of-range pages clamp to the last page, so a stale `?page=` after a delete still shows rows. */
export function paginate<T>(
  items: readonly T[],
  rawPage: string | undefined,
  pageSize: number = LIST_PAGE_SIZE,
): Paginated<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize))
  const page = Math.min(parsePage(rawPage), pageCount)
  const start = (page - 1) * pageSize
  return { pageItems: items.slice(start, start + pageSize), page, pageCount }
}
