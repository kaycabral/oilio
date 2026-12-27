import { describe, expect, it } from 'vitest'
import { TIER_MONTHLY_PRICE_BRL, tierPriceLabel } from './prices'

describe('tier prices', () => {
  it('labels the monthly price of each cycle in reais', () => {
    expect(tierPriceLabel('pro', 'monthly')).toBe('R$ 149')
    expect(tierPriceLabel('max', 'annual')).toBe('R$ 207')
    expect(tierPriceLabel('free', 'monthly')).toBe('R$ 0')
  })

  it('never charges more on the annual cycle', () => {
    for (const price of Object.values(TIER_MONTHLY_PRICE_BRL)) {
      expect(price.annual).toBeLessThanOrEqual(price.monthly)
    }
  })
})
