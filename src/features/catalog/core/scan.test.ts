import { describe, expect, it } from 'vitest'
import { displayCode, parseScanInput, placeholderName } from './scan'

describe('parseScanInput', () => {
  it('reads a bare scan as one unit without price', () => {
    expect(parseScanInput({ code: '7898923820347', quantity: '', price: '' })).toEqual({
      gtin14: '07898923820347',
      quantity: 1,
      priceCents: null,
    })
  })

  it('reads quantity and price', () => {
    expect(parseScanInput({ code: ' 7898923820347\n', quantity: '24', price: '7,90' })).toEqual({
      gtin14: '07898923820347',
      quantity: 24,
      priceCents: 790,
    })
  })

  it('rejects a bad code, quantity or price', () => {
    expect(parseScanInput({ code: '7898923820348', quantity: '', price: '' })).toBe(
      'Código de barras inválido',
    )
    expect(parseScanInput({ code: '7898923820347', quantity: '0', price: '' })).toBe(
      'Quantidade inválida',
    )
    expect(parseScanInput({ code: '7898923820347', quantity: 'abc', price: '' })).toBe(
      'Quantidade inválida',
    )
    expect(parseScanInput({ code: '7898923820347', quantity: '100001', price: '' })).toBe(
      'Quantidade inválida',
    )
    expect(parseScanInput({ code: '7898923820347', quantity: '1', price: '0' })).toBe(
      'Preço inválido',
    )
    expect(parseScanInput({ code: '7898923820347', quantity: '1', price: 'x' })).toBe(
      'Preço inválido',
    )
  })
})

describe('placeholderName / displayCode', () => {
  it('shows the printed EAN', () => {
    expect(placeholderName('07898923820347')).toBe('Produto 7898923820347')
    expect(displayCode('17898923820344')).toBe('17898923820344')
  })
})
