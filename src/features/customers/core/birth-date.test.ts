import { describe, expect, it } from 'vitest'
import { birthDateToIso, isoToBirthDate, maskBirthDate } from './birth-date'

const today = new Date(2026, 11, 8)

describe('maskBirthDate', () => {
  it('inserts slashes and caps at six digits', () => {
    expect(maskBirthDate('1')).toBe('1')
    expect(maskBirthDate('150')).toBe('15/0')
    expect(maskBirthDate('15/03/9')).toBe('15/03/9')
    expect(maskBirthDate('15039012')).toBe('15/03/90')
  })
})

describe('birthDateToIso', () => {
  it('maps two-digit years to the most recent past year', () => {
    expect(birthDateToIso('15/03/90', today)).toBe('1990-03-15')
    expect(birthDateToIso('01/01/05', today)).toBe('2005-01-01')
    expect(birthDateToIso('08/12/26', today)).toBe('2026-12-08')
    expect(birthDateToIso('09/12/26', today)).toBeNull()
    expect(birthDateToIso('01/01/27', today)).toBe('1927-01-01')
  })

  it('rejects incomplete or impossible dates', () => {
    expect(birthDateToIso('15/03/9', today)).toBeNull()
    expect(birthDateToIso('31/02/90', today)).toBeNull()
    expect(birthDateToIso('00/01/90', today)).toBeNull()
  })

  it('defaults to the current date', () => {
    expect(birthDateToIso('15/03/90')).toBe('1990-03-15')
  })
})

describe('isoToBirthDate', () => {
  it('formats ISO dates and tolerates empty values', () => {
    expect(isoToBirthDate('1990-03-15')).toBe('15/03/90')
    expect(isoToBirthDate(null)).toBe('')
    expect(isoToBirthDate('bad')).toBe('')
  })
})
