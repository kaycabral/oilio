import { describe, expect, it } from 'vitest'

import { pickRememberedUnit } from './remembered-unit'

const UNITS = [{ id: 'u1' }, { id: 'u2' }]

describe('pickRememberedUnit', () => {
  it('returns the first candidate that is still accessible', () => {
    expect(pickRememberedUnit(UNITS, ['u2', 'u1'])).toBe('u2')
  })

  it('skips missing or no-longer-accessible candidates', () => {
    expect(pickRememberedUnit(UNITS, [null, 'removed', 'u1'])).toBe('u1')
  })

  it('returns null when nothing remembered is valid', () => {
    expect(pickRememberedUnit(UNITS, [null, 'removed'])).toBeNull()
    expect(pickRememberedUnit([], ['u1'])).toBeNull()
  })
})
