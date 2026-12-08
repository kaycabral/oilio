import { certificateExpiresSoon, formatAccessKey } from '@/domain/types/fiscal'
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
