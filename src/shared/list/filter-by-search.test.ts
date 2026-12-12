import { describe, expect, it } from 'vitest'

import { filterBySearch } from './filter-by-search'

type Row = { name: string; email: string | null }

const rows: Row[] = [
  { name: 'Ana Paula', email: 'ana@example.com' },
  { name: 'Bruno Lima', email: null },
  { name: 'Carla Souza', email: 'CARLA@EXAMPLE.COM' },
]

const fields = (r: Row): (string | null)[] => [r.name, r.email]

describe('filterBySearch', () => {
  it('returns a fresh copy of every item for an empty query', () => {
    const out = filterBySearch(rows, '', fields)
    expect(out).toEqual(rows)
    expect(out).not.toBe(rows)
  })

  it('treats a whitespace-only query as empty (whole set, unchanged)', () => {
    expect(filterBySearch(rows, '   ', fields)).toEqual(rows)
  })

  it('matches a case-insensitive substring across the provided fields', () => {
    expect(filterBySearch(rows, 'lima', fields)).toEqual([rows[1]])
    expect(filterBySearch(rows, 'ANA', fields)).toEqual([rows[0]])
  })

  it('matches against any field, not just the first', () => {
    expect(filterBySearch(rows, 'carla@example', fields)).toEqual([rows[2]])
  })

  it('tolerates null/undefined field values without throwing', () => {
    expect(filterBySearch(rows, 'bruno', fields)).toEqual([rows[1]])
  })

  it('returns an empty list when nothing matches', () => {
    expect(filterBySearch(rows, 'zzz', fields)).toEqual([])
  })

  it('ignores accents and case in both query and fields', () => {
    const items = [
      { name: 'Açúcar', email: null },
      { name: 'João', email: null },
    ]
    expect(filterBySearch(items, 'acucar', fields)).toEqual([items[0]])
    expect(filterBySearch(items, 'JOAO', fields)).toEqual([items[1]])
    expect(filterBySearch(items, 'joão', fields)).toEqual([items[1]])
  })

  it('keeps digits and punctuation in the term', () => {
    const items = [{ name: 'Ana', email: '(11) 9999-0000' }]
    expect(filterBySearch(items, '9999-0000', fields)).toEqual(items)
  })
})
