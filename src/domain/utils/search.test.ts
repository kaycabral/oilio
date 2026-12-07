import { describe, expect, it } from 'vitest'

import { matchesSearch, normalizeSearch, searchWords } from './search'

describe('normalizeSearch', () => {
  it('drops accents, case and outer spaces', () => {
    expect(normalizeSearch('  Tijolo CERÂMICO ')).toBe('tijolo ceramico')
  })
})

describe('searchWords', () => {
  it('splits on any whitespace and drops empties', () => {
    expect(searchWords('  areia   média ')).toEqual(['areia', 'media'])
    expect(searchWords('   ')).toEqual([])
  })
})

describe('matchesSearch', () => {
  const sand = ['Areia média lavada', 'ARE-01', '07891234567890']

  it('matches everything for an empty query', () => {
    expect(matchesSearch([], sand)).toBe(true)
  })

  it('needs every word, in any field, ignoring accents', () => {
    expect(matchesSearch(searchWords('media areia'), sand)).toBe(true)
    expect(matchesSearch(searchWords('are-01'), sand)).toBe(true)
    expect(matchesSearch(searchWords('areia fina'), sand)).toBe(false)
  })

  it('finds a barcode typed without the GTIN-14 leading zero', () => {
    expect(matchesSearch(searchWords('7891234567890'), sand)).toBe(true)
  })

  it('matches digits across separators', () => {
    expect(matchesSearch(searchWords('99999'), ['Ana', '(11) 99999-0000'])).toBe(true)
    expect(matchesSearch(searchWords('12a'), ['Ana', '(11) 99999-0000'])).toBe(false)
  })

  it('ignores missing fields', () => {
    expect(matchesSearch(searchWords('corte'), ['Corte', null, undefined])).toBe(true)
  })
})
