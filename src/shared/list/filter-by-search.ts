import { normalizeSearch } from '@/domain'

export function filterBySearch<T>(
  items: readonly T[],
  query: string,
  fields: (item: T) => readonly (string | null | undefined)[],
): T[] {
  const term = normalizeSearch(query)
  if (!term) return [...items]
  return items.filter((item) =>
    fields(item).some((value) => normalizeSearch(value ?? '').includes(term)),
  )
}
