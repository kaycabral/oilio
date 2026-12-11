import { contingencyDeadline, formatDeadline } from '@/features/fiscal/core/nfce-contingency'
import { describe, expect, it } from 'vitest'

describe('contingencyDeadline', () => {
  it('gives 24 hours to transmit a contingency NFC-e', () => {
    expect(contingencyDeadline('2026-12-10T12:00:00.000Z').toISOString()).toBe(
      '2026-12-11T12:00:00.000Z',
    )
  })

  it('shows the deadline in the unit time zone', () => {
    expect(formatDeadline(new Date('2026-12-11T12:00:00.000Z'), 'America/Manaus')).toBe(
      '11/12, 08:00',
    )
  })
})
