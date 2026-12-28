import {
  DEFAULT_SCALE_LAYOUT,
  labelTotalFits,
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

describe('labelTotalFits', () => {
  it('accepts every price a label can carry next to its own weight', () => {
    for (const unitPriceCents of [990, 2490, 12990, 49900]) {
      for (let printed = unitPriceCents / 10; printed <= 9999; printed += 7) {
        const quantity = weightFromPrice(printed, unitPriceCents) ?? 0
        expect(labelTotalFits(printed, { quantity, unitPriceCents })).toBe(true)
      }
    }
  })

  it('refuses a price that does not belong to the weight', () => {
    expect(labelTotalFits(100, { quantity: 0.384, unitPriceCents: 12990 })).toBe(false)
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
      labelTotalCents: 1250,
    })
  })

  it('keeps the printed price of several packages and derives the weight from it', () => {
    expect(matchScaleLabel('2001230012502', DEFAULT_SCALE_LAYOUT, options, 3)).toEqual({
      option: options[1],
      quantity: 1.5,
      labelTotalCents: 3750,
    })
  })

  it('has no printed price on a weight label', () => {
    const weight = { codeLength: 5, value: 'weight' } as const
    expect(matchScaleLabel('2001230012502', weight, options, 2)).toEqual({
      option: options[1],
      quantity: 2.5,
    })
  })

  it('ignores unknown codes and other barcodes', () => {
    expect(matchScaleLabel('2009990012503', DEFAULT_SCALE_LAYOUT, options)).toBeNull()
    expect(matchScaleLabel('7891234567895', DEFAULT_SCALE_LAYOUT, options)).toBeNull()
  })
})
