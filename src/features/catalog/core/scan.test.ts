import { describe, expect, it } from 'vitest'
import {
  displayCode,
  isPlaceholderName,
  mergeScan,
  parseScanInput,
  patchEntry,
  placeholderName,
  type ScanResult,
} from './scan'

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

describe('scan session', () => {
  const scan = (
    gtin14: string,
    extra: Partial<Extract<ScanResult, { ok: true }>> = {},
  ): Extract<ScanResult, { ok: true }> => ({
    ok: true,
    outcome: 'created',
    gtin14,
    code: gtin14.slice(1),
    name: placeholderName(gtin14),
    stock: 1,
    priced: false,
    pendingNcm: false,
    quantity: 1,
    ...extra,
  })

  it('flags the row while the product waits for its NCM, following the latest scan', () => {
    const pending = mergeScan([], scan('07890000000001', { pendingNcm: true }), 1)
    expect(pending[0]).toMatchObject({ pendingNcm: true })
    expect(mergeScan(pending, scan('07890000000001', { outcome: 'counted' }), 2)[0]).toMatchObject({
      pendingNcm: false,
    })
  })

  it('keeps one row per product, summing the session count on top', () => {
    let entries = mergeScan([], scan('07890000000001'), 1)
    entries = mergeScan(entries, scan('07890000000002'), 2)
    entries = mergeScan(
      entries,
      scan('07890000000001', { outcome: 'counted', stock: 3, quantity: 2 }),
      3,
    )
    expect(entries.map((entry) => [entry.gtin14, entry.sessionQuantity, entry.flash])).toEqual([
      ['07890000000001', 3, 3],
      ['07890000000002', 1, 2],
    ])
    expect(entries[0]).toMatchObject({ created: true, stock: 3, priced: false })
  })

  it('remembers a price given on any scan', () => {
    const priced = mergeScan([], scan('07890000000001', { priced: true, outcome: 'counted' }), 1)
    expect(mergeScan(priced, scan('07890000000001', { outcome: 'counted' }), 2)[0]).toMatchObject({
      priced: true,
      created: false,
    })
  })

  it('patches one row and spots placeholders', () => {
    const entries = mergeScan([], scan('07890000000001'), 1)
    expect(patchEntry(entries, '07890000000001', { name: 'Sifão' })[0]?.name).toBe('Sifão')
    expect(patchEntry(entries, 'other', { name: 'x' })).toEqual(entries)
    expect(isPlaceholderName('Produto 7890000000001', '07890000000001')).toBe(true)
    expect(isPlaceholderName('Sifão', '07890000000001')).toBe(false)
  })
})
