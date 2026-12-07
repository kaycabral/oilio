import { describe, expect, it } from 'vitest'

import { isFreeQuota, quotaAmount, quotaReachedMessage } from './free-quotas'

describe('free quotas', () => {
  it('recognizes only the app quotas', () => {
    expect(isFreeQuota('customers')).toBe(true)
    expect(isFreeQuota('selfBookingsPerMonth')).toBe(false)
  })

  it('writes the amount in singular or plural', () => {
    expect(quotaAmount('plans', 1)).toBe('1 plano de assinatura')
    expect(quotaAmount('customers', 100)).toBe('100 clientes')
  })

  it('builds the copy from the current limit', () => {
    expect(quotaReachedMessage('customers', 250)).toContain('250 clientes')
    expect(quotaReachedMessage('categories', 5)).toBe(
      'O plano Grátis permite até 5 categorias. Assine o Pro para ter categorias sem limite.',
    )
  })
})
