import { describe, expect, it } from 'vitest'

import { orgColorIndex } from './org-avatar'

describe('orgColorIndex', () => {
  it('gives each business the same color every time', () => {
    expect(orgColorIndex('org-a')).toBe(orgColorIndex('org-a'))
  })

  it('spreads businesses over the palette', () => {
    const colors = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => orgColorIndex(`org-${id}`)))
    expect(colors.size).toBeGreaterThan(1)
  })
})
