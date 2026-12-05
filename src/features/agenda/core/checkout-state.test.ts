import { describe, expect, it } from 'vitest'
import { checkoutStateOf, isPendingCharge } from './checkout-state'

const NOW = Date.parse('2026-12-05T15:00:00Z')
const PAST_END = '2026-12-05T14:00:00Z'
const FUTURE_END = '2026-12-05T16:00:00Z'
const OPEN = { orderId: 'o', status: 'open' as const }
const CLOSED = { orderId: 'o', status: 'closed' as const }

function appt(
  status: 'scheduled' | 'in_service' | 'completed' | 'cancelled' | 'no_show',
  endAt = FUTURE_END,
) {
  return { status, endAt }
}

describe('checkoutStateOf', () => {
  it('keeps the appointment status before its time is over', () => {
    expect(checkoutStateOf(appt('scheduled'), null, NOW)).toBe('scheduled')
    expect(checkoutStateOf(appt('in_service'), OPEN, NOW)).toBe('in_service')
    expect(checkoutStateOf(appt('cancelled'), null, NOW)).toBe('cancelled')
    expect(checkoutStateOf(appt('no_show'), null, NOW)).toBe('no_show')
  })

  it('treats a scheduled appointment whose time is over as being attended', () => {
    expect(checkoutStateOf(appt('scheduled', PAST_END), null, NOW)).toBe('in_service')
  })

  it('splits attended into to charge and paid by the sale', () => {
    expect(checkoutStateOf(appt('completed'), null, NOW)).toBe('to_charge')
    expect(checkoutStateOf(appt('completed'), OPEN, NOW)).toBe('to_charge')
    expect(checkoutStateOf(appt('completed'), CLOSED, NOW)).toBe('paid')
  })

  it('counts a closed sale as paid even if nobody finished the attendance', () => {
    expect(checkoutStateOf(appt('in_service', PAST_END), CLOSED, NOW)).toBe('paid')
    expect(checkoutStateOf(appt('cancelled'), CLOSED, NOW)).toBe('cancelled')
  })
})

describe('isPendingCharge', () => {
  it('flags attended and unpaid appointments', () => {
    expect(isPendingCharge(appt('completed'), null, NOW)).toBe(true)
    expect(isPendingCharge(appt('completed'), CLOSED, NOW)).toBe(false)
  })

  it('flags appointments left open after their time without forcing a finish', () => {
    expect(isPendingCharge(appt('in_service', PAST_END), OPEN, NOW)).toBe(true)
    expect(isPendingCharge(appt('scheduled', PAST_END), null, NOW)).toBe(true)
  })

  it('leaves upcoming, ongoing, cancelled and no-show appointments alone', () => {
    expect(isPendingCharge(appt('scheduled'), null, NOW)).toBe(false)
    expect(isPendingCharge(appt('in_service'), OPEN, NOW)).toBe(false)
    expect(isPendingCharge(appt('cancelled', PAST_END), null, NOW)).toBe(false)
    expect(isPendingCharge(appt('no_show', PAST_END), null, NOW)).toBe(false)
  })
})
