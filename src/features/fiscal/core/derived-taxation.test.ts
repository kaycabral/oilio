import type { StRule } from '@/domain/utils/icms-st'
import { describe, expect, it } from 'vitest'

import {
  derivationRegime,
  deriveItemTaxation,
  parseDerivedTaxationForm,
  resolveSt,
  type DerivationInput,
} from './derived-taxation'

function rule(cest: string, ncmPrefixes: string[], extra: Partial<StRule> = {}): StRule {
  return {
    uf: 'AM',
    segment: cest.slice(0, 2),
    cest,
    ncmPrefixes,
    description: 'x',
    validFrom: '2023-01-01',
    validTo: null,
    ...extra,
  }
}

const RULES: StRule[] = [
  rule('1000100', ['32081010']),
  rule('1000200', ['3209']),
  rule('1000300', ['3209']),
  rule('2800100', ['3304']),
  rule('1700100', ['1905']),
  rule('1000400', ['7318'], { validTo: '2024-01-01' }),
]

function input(over: Partial<DerivationInput> = {}): DerivationInput {
  return {
    regime: 'simples_nacional',
    normalRegime: null,
    uf: 'am',
    internalIcmsRate: 20,
    rules: RULES,
    on: '2026-12-25',
    base: null,
    item: { ncm: '84713012', cest: null, fiscal: null },
    ...over,
  }
}

describe('resolveSt', () => {
  it('is normal off the list, out of force or only in channel/other segments', () => {
    expect(resolveSt({ uf: 'AM', ncm: '84713012', cest: null, on: '2026-12-25' }, RULES)).toEqual({
      kind: 'normal',
    })
    expect(resolveSt({ uf: 'AM', ncm: '73181500', cest: null, on: '2026-12-25' }, RULES)).toEqual({
      kind: 'normal',
    })
    expect(resolveSt({ uf: 'AM', ncm: '33041000', cest: null, on: '2026-12-25' }, RULES)).toEqual({
      kind: 'normal',
    })
    expect(resolveSt({ uf: 'AM', ncm: '19053100', cest: null, on: '2026-12-25' }, RULES)).toEqual({
      kind: 'normal',
    })
    expect(resolveSt({ uf: 'SP', ncm: '32081010', cest: null, on: '2026-12-25' }, RULES)).toEqual({
      kind: 'normal',
    })
  })

  it('settles by CEST, by the single in-context CEST, or asks', () => {
    expect(
      resolveSt({ uf: 'AM', ncm: '19053100', cest: '1700100', on: '2026-12-25' }, RULES),
    ).toEqual({
      kind: 'st',
      cest: '1700100',
    })
    expect(resolveSt({ uf: 'AM', ncm: '32081010', cest: null, on: '2026-12-25' }, RULES)).toEqual({
      kind: 'st',
      cest: '1000100',
    })
    expect(resolveSt({ uf: 'AM', ncm: '32091000', cest: null, on: '2026-12-25' }, RULES)).toEqual({
      kind: 'ambiguous',
      candidates: ['1000200', '1000300'],
    })
    expect(
      resolveSt({ uf: 'AM', ncm: '32091000', cest: '1000300', on: '2026-12-25' }, RULES),
    ).toEqual({
      kind: 'st',
      cest: '1000300',
    })
  })
})

describe('derivationRegime', () => {
  it('maps Simples/MEI and needs the normal regime otherwise', () => {
    expect(derivationRegime('mei', null)).toBe('simples')
    expect(derivationRegime('simples_nacional', 'real')).toBe('simples')
    expect(derivationRegime('other', null)).toBeNull()
    expect(derivationRegime('other', 'real')).toBe('real')
  })
})

describe('deriveItemTaxation', () => {
  it('derives a normal Simples item from the store identification', () => {
    const result = deriveItemTaxation(
      input({ item: { ncm: '8471.30.12', cest: null, fiscal: { origin: '2' } } }),
    )
    expect(result).toEqual({
      ok: true,
      value: {
        ncm: '84713012',
        cest: null,
        st: false,
        fiscal: {
          origin: '2',
          cfop: '5102',
          icms: { code: '102' },
          pisCofins: { cst: '49' },
          ibsCbs: { cst: '000', classification: '000001' },
        },
        sources: { ncm: 'store', cest: null, taxation: 'rule' },
      },
    })
  })

  it('takes NCM, CEST and tax unit from the base and ignores the store taxation', () => {
    const result = deriveItemTaxation(
      input({
        base: { ncm: '32081010', cest: '1000100', utrib: 'L' },
        item: {
          ncm: '99999999',
          cest: null,
          fiscal: {
            cfop: '5102',
            icms: { code: '102' },
            taxUnit: { unit: 'GL', factor: 3.6 },
            service: { nbs: '123456789' },
          },
        },
      }),
    )
    expect(result.ok && result.value).toMatchObject({
      ncm: '32081010',
      cest: '1000100',
      st: true,
      fiscal: {
        origin: '0',
        cfop: '5405',
        icms: { code: '500' },
        taxUnit: { unit: 'L', factor: 3.6 },
        service: { nbs: '123456789' },
      },
      sources: { ncm: 'base', cest: 'base' },
    })
  })

  it('marks a CEST found by the rule and keeps the store tax unit without base unit', () => {
    const result = deriveItemTaxation(
      input({
        base: { ncm: null, cest: null, utrib: null },
        item: { ncm: '32081010', cest: null, fiscal: { taxUnit: { unit: 'UN', factor: 2 } } },
      }),
    )
    expect(result.ok && result.value.sources).toEqual({
      ncm: 'store',
      cest: 'rule',
      taxation: 'rule',
    })
    expect(result.ok && result.value.fiscal.taxUnit).toEqual({ unit: 'UN', factor: 2 })
  })

  it('keeps a store CEST off the list as informed', () => {
    const result = deriveItemTaxation(
      input({ item: { ncm: '84713012', cest: '2100100', fiscal: null } }),
    )
    expect(result.ok && result.value.sources.cest).toBe('store')
  })

  it('uses CST and the regime PIS/COFINS rates for the normal regime', () => {
    const presumido = deriveItemTaxation(input({ regime: 'other', normalRegime: 'presumido' }))
    expect(presumido.ok && presumido.value.fiscal).toMatchObject({
      icms: { code: '00', rate: 20 },
      pisCofins: { cst: '01', pisRate: 0.65, cofinsRate: 3 },
    })
    const real = deriveItemTaxation(
      input({
        regime: 'other',
        normalRegime: 'real',
        internalIcmsRate: null,
        item: { ncm: '32081010', cest: null, fiscal: null },
      }),
    )
    expect(real.ok && real.value.fiscal).toMatchObject({
      cfop: '5405',
      icms: { code: '60' },
      pisCofins: { cst: '01', pisRate: 1.65, cofinsRate: 7.6 },
    })
    const unknownRate = deriveItemTaxation(
      input({ regime: 'other', normalRegime: 'real', internalIcmsRate: null }),
    )
    expect(unknownRate.ok && unknownRate.value.fiscal.icms).toEqual({ code: '00', rate: 0 })
  })

  it('fails without the normal regime, without NCM or with an ambiguous CEST', () => {
    expect(deriveItemTaxation(input({ regime: 'other' }))).toEqual({
      ok: false,
      error: 'normal_regime_required',
      candidates: [],
    })
    expect(deriveItemTaxation(input({ item: { ncm: '123', cest: null, fiscal: null } }))).toEqual({
      ok: false,
      error: 'product_without_ncm',
      candidates: [],
    })
    expect(
      deriveItemTaxation(input({ item: { ncm: '32091000', cest: null, fiscal: null } })),
    ).toEqual({ ok: false, error: 'item_cest_required', candidates: ['1000200', '1000300'] })
  })
})

describe('parseDerivedTaxationForm', () => {
  function form(values: Record<string, string>): FormData {
    const data = new FormData()
    for (const [key, value] of Object.entries(values)) data.set(key, value)
    return data
  }

  it('reads the switch and drops the normal regime for Simples', () => {
    expect(
      parseDerivedTaxationForm(
        form({ unitId: 'u', derivedTaxation: 'on', normalRegime: 'real' }),
        'mei',
      ),
    ).toEqual({ unitId: 'u', enabled: true, normalRegime: null })
    expect(parseDerivedTaxationForm(form({ unitId: 'u' }), 'other')).toEqual({
      unitId: 'u',
      enabled: false,
      normalRegime: null,
    })
    expect(
      parseDerivedTaxationForm(
        form({ unitId: 'u', derivedTaxation: 'on', normalRegime: 'presumido' }),
        'other',
      ),
    ).toEqual({ unitId: 'u', enabled: true, normalRegime: 'presumido' })
  })

  it('refuses a missing unit, an unknown regime or a normal unit without regime', () => {
    expect(parseDerivedTaxationForm(form({}), 'mei')).toBe('Unidade não informada')
    expect(parseDerivedTaxationForm(form({ unitId: 'u', normalRegime: 'x' }), null)).toBe(
      'Regime tributário inválido',
    )
    expect(parseDerivedTaxationForm(form({ unitId: 'u', derivedTaxation: 'on' }), null)).toMatch(
      /Lucro Presumido/,
    )
  })
})
