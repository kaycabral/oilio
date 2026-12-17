import { describe, expect, it } from 'vitest'
import { catalogPriceLabel } from './catalog-price'

describe('catalogPriceLabel', () => {
  it('hides a price on request', () => {
    expect(catalogPriceLabel(null, false)).toBe('Sob consulta')
  })

  it('shows a fixed price as is', () => {
    expect(catalogPriceLabel(5000, false)).toMatch(/^R\$\s50,00$/)
  })

  it('shows a starting price as a minimum', () => {
    expect(catalogPriceLabel(20000, true)).toMatch(/^a partir de R\$\s200,00$/)
  })
})
