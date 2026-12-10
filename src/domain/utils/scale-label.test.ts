import {
  DEFAULT_SCALE_LAYOUT,
  matchScaleLabel,
  parseScaleLabel,
  weightFromPrice,
} from '@/domain/utils/scale-label'
import { describe, expect, it } from 'vitest'

describe('parseScaleLabel', () => {
  it('reads the product code and the price of a price label', () => {
    expect(parseScaleLabel('2001230012502', DEFAULT_SCALE_LAYOUT)).toEqual({
      productCode: '00123',
      priceCents: 1250,
    })
  })

  it('reads the weight of a weight label', () => {
    expect(parseScaleLabel('2001230012502', { codeLength: 4, value: 'weight' })).toEqual({
      productCode: '0012',
      weightKg: 1.25,
    })
  })

  it.each(['7891234567895', '2001230012508', '200123'])('refuses %s', (barcode) => {
    expect(parseScaleLabel(barcode, DEFAULT_SCALE_LAYOUT)).toBeNull()
  })
})

describe('weightFromPrice', () => {
  it('derives the weight from the total and the price per kg', () => {
    expect(weightFromPrice(1250, 2500)).toBe(0.5)
  })

  it('needs a positive price per kg', () => {
    expect(weightFromPrice(1250, 0)).toBeNull()
  })
})

describe('matchScaleLabel', () => {
  const options = [
    { code: null, priceCents: 100 },
    { code: '123', priceCents: 2500 },
  ]

  it('finds the product by its code and computes the quantity', () => {
    expect(matchScaleLabel('2001230012502', DEFAULT_SCALE_LAYOUT, options)).toEqual({
      option: options[1],
      quantity: 0.5,
    })
  })

  it('ignores unknown codes and other barcodes', () => {
    expect(matchScaleLabel('2009990012503', DEFAULT_SCALE_LAYOUT, options)).toBeNull()
    expect(matchScaleLabel('7891234567895', DEFAULT_SCALE_LAYOUT, options)).toBeNull()
  })
})
