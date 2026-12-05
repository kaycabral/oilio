import { describe, expect, it } from 'vitest'
import { checkoutStateOf, countToCharge } from './checkout-state'

describe('checkoutStateOf', () => {
  it('keeps the appointment status before attendance ends', () => {
    expect(checkoutStateOf('scheduled', null)).toBe('scheduled')
    expect(checkoutStateOf('in_service', { orderId: 'o', status: 'open' })).toBe('in_service')
    expect(checkoutStateOf('cancelled', null)).toBe('cancelled')
    expect(checkoutStateOf('no_show', null)).toBe('no_show')
  })

  it('splits attended into to charge and paid by the sale', () => {
    expect(checkoutStateOf('completed', null)).toBe('to_charge')
    expect(checkoutStateOf('completed', { orderId: 'o', status: 'open' })).toBe('to_charge')
    expect(checkoutStateOf('completed', { orderId: 'o', status: 'closed' })).toBe('paid')
  })
})

describe('countToCharge', () => {
  it('counts attended appointments whose sale is not closed', () => {
    const appointments = [
      { id: 'a', status: 'completed' as const },
      { id: 'b', status: 'completed' as const },
      { id: 'c', status: 'scheduled' as const },
    ]
    expect(countToCharge(appointments, { b: { orderId: 'o', status: 'closed' } })).toBe(1)
  })
})
