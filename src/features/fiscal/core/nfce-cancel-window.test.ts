import {
  nfceCancelDeadline,
  nfceCancelMinutes,
  saleCancelPlan,
} from '@/features/fiscal/core/nfce-cancel-window'
import { describe, expect, it } from 'vitest'

const AUTHORIZED_AT = '2026-12-10T12:00:00.000Z'
const doc = (status: 'authorized' | 'cancelled' | 'contingency' | 'pending' | 'rejected') => ({
  id: 'doc-1',
  status,
  authorizedAt: status === 'authorized' ? AUTHORIZED_AT : null,
})

describe('nfceCancelMinutes', () => {
  it('gives 30 minutes in Amazonas and 24 hours elsewhere', () => {
    expect(nfceCancelMinutes('AM')).toBe(30)
    expect(nfceCancelMinutes('am')).toBe(30)
    expect(nfceCancelMinutes('SP')).toBe(1440)
    expect(nfceCancelMinutes(null)).toBe(1440)
  })
})

describe('nfceCancelDeadline', () => {
  it('counts from the authorization', () => {
    expect(nfceCancelDeadline(AUTHORIZED_AT, 'AM').toISOString()).toBe('2026-12-10T12:30:00.000Z')
  })
})

describe('saleCancelPlan', () => {
  const inWindow = new Date('2026-12-10T12:10:00.000Z')

  it('cancels only the sale without a live note', () => {
    expect(saleCancelPlan([], 'AM', 'America/Manaus', inWindow)).toEqual({ kind: 'sale_only' })
    expect(saleCancelPlan([doc('rejected'), doc('cancelled')], 'AM', 'UTC', inWindow)).toEqual({
      kind: 'sale_only',
    })
  })

  it('cancels the note with the sale inside the window', () => {
    expect(saleCancelPlan([doc('authorized')], 'AM', 'America/Manaus', inWindow)).toEqual({
      kind: 'with_nfce',
      documentId: 'doc-1',
    })
  })

  it('leaves the window to SEFAZ when the authorization time is unknown', () => {
    expect(
      saleCancelPlan([{ id: 'doc-1', status: 'authorized', authorizedAt: null }], 'AM', 'UTC'),
    ).toEqual({ kind: 'with_nfce', documentId: 'doc-1' })
  })

  it('refuses after the window, naming the deadline in the unit time zone', () => {
    const plan = saleCancelPlan(
      [doc('authorized')],
      'AM',
      'America/Manaus',
      new Date('2026-12-10T13:00:00.000Z'),
    )
    expect(plan.kind).toBe('blocked')
    expect(plan.kind === 'blocked' ? plan.message : '').toContain('10/12, 08:30')
  })

  it('refuses while the note is not confirmed by SEFAZ', () => {
    expect(saleCancelPlan([doc('contingency')], 'AM', 'UTC', inWindow).kind).toBe('blocked')
    expect(saleCancelPlan([doc('pending')], 'AM', 'UTC', inWindow).kind).toBe('blocked')
  })
})
