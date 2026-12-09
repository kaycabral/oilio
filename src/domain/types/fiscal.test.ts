import {
  certificateExpiresSoon,
  formatAccessKey,
  isValidStateRegistration,
} from '@/domain/types/fiscal'
import { describe, expect, it } from 'vitest'

describe('certificateExpiresSoon', () => {
  const now = new Date('2026-12-08T12:00:00Z')

  it('warns within the renewal notice', () => {
    expect(certificateExpiresSoon('2026-12-20T00:00:00Z', now)).toBe(true)
    expect(certificateExpiresSoon('2026-12-01T00:00:00Z', now)).toBe(true)
  })

  it('stays quiet before the notice or without a certificate', () => {
    expect(certificateExpiresSoon('2027-03-01T00:00:00Z', now)).toBe(false)
    expect(certificateExpiresSoon(null, now)).toBe(false)
  })
})

describe('formatAccessKey', () => {
  it('groups the key in fours', () => {
    expect(formatAccessKey('13261211222333000181650010000000011123456780')).toBe(
      '1326 1211 2223 3300 0181 6500 1000 0000 0111 2345 6780',
    )
  })
})

describe('isValidStateRegistration', () => {
  const MANAUS = '1302603'

  it('checks the Amazonas check digit', () => {
    expect(isValidStateRegistration('999999990', MANAUS)).toBe(true)
    expect(isValidStateRegistration('053456785', MANAUS)).toBe(true)
    expect(isValidStateRegistration('053123450', MANAUS)).toBe(true)
    expect(isValidStateRegistration('053456789', MANAUS)).toBe(false)
  })

  it('takes 11 minus a small sum as the check digit', () => {
    expect(isValidStateRegistration('000000019', MANAUS)).toBe(true)
  })

  it('requires nine digits in Amazonas', () => {
    expect(isValidStateRegistration('05345678', MANAUS)).toBe(false)
  })

  it('checks the digits of the state of the city', () => {
    expect(isValidStateRegistration('110042490114', '3550308')).toBe(true)
    expect(isValidStateRegistration('123456789', '3550308')).toBe(false)
    expect(isValidStateRegistration('123456789', '9900000')).toBe(false)
  })
})
