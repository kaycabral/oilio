import { paginate, parsePage } from '@/shared/list/paginate'
import { describe, expect, it } from 'vitest'

const items = Array.from({ length: 25 }, (_, i) => i + 1)

describe('parsePage', () => {
  it.each([
    [undefined, 1],
    ['', 1],
    ['abc', 1],
    ['0', 1],
    ['-2', 1],
    ['1.5', 1],
    ['3', 3],
  ])('parses %j as %i', (raw, expected) => {
    expect(parsePage(raw)).toBe(expected)
  })
})

describe('paginate', () => {
  it('returns the first page by default', () => {
    expect(paginate(items, undefined)).toEqual({
      pageItems: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      page: 1,
      pageCount: 3,
    })
  })

  it('returns the requested page', () => {
    expect(paginate(items, '3')).toEqual({ pageItems: [21, 22, 23, 24, 25], page: 3, pageCount: 3 })
  })

  it('clamps a page past the end to the last page', () => {
    expect(paginate(items, '9').page).toBe(3)
  })

  it('keeps one empty page for an empty list', () => {
    expect(paginate([], '2')).toEqual({ pageItems: [], page: 1, pageCount: 1 })
  })

  it('honors a custom page size', () => {
    expect(paginate(items, '2', 20).pageItems).toEqual([21, 22, 23, 24, 25])
  })
})
