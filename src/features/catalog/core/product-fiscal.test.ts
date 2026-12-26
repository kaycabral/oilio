import {
  fiscalFieldsForMode,
  NCM_REQUIRED_ERROR,
  ncmRequiredError,
  parseProductFiscalForm,
  parseServiceFiscalForm,
  productFiscalMode,
} from '@/features/catalog/core/product-fiscal'
import { describe, expect, it } from 'vitest'

function form(values: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

describe('parseProductFiscalForm', () => {
  it('keeps nothing when every field is blank', () => {
    expect(parseProductFiscalForm(form({}))).toEqual({ ncm: null, cest: null, fiscal: null })
  })

  it('reads only the identification, never taxation codes', () => {
    expect(
      parseProductFiscalForm(
        form({
          cest: '10.001.00',
          fiscalOrigin: '1',
          fiscalCfop: '5.405',
          fiscalIcmsCode: '60',
          fiscalPisCofinsCst: '04',
        }),
      ),
    ).toEqual({ ncm: null, cest: '1000100', fiscal: { origin: '1' } })
  })

  it('reads the taxable unit of a box sold whole', () => {
    expect(parseProductFiscalForm(form({ fiscalTaxUnit: 'un', fiscalTaxFactor: '12' }))).toEqual({
      ncm: null,
      cest: null,
      fiscal: { taxUnit: { unit: 'UN', factor: 12 } },
    })
  })

  it.each([
    [
      { fiscalTaxUnit: 'unidade', fiscalTaxFactor: '1' },
      'A unidade tributável tem até 6 letras ou números',
    ],
    [{ fiscalTaxUnit: 'UN' }, 'Informe quantas unidades tributáveis há em cada unidade vendida'],
    [{ ncm: '2523' }, 'O NCM tem 8 dígitos'],
    [{ cest: '123' }, 'O CEST tem 7 dígitos'],
    [{ fiscalOrigin: '9' }, 'Origem da mercadoria vai de 0 a 8'],
  ])('refuses %o', (values, error) => {
    expect(parseProductFiscalForm(form(values))).toBe(error)
  })
})

describe('parseServiceFiscalForm', () => {
  it('keeps nothing when every field is blank, so the unit defaults apply', () => {
    expect(parseServiceFiscalForm(form({}))).toBeNull()
  })

  it('reads the service codes', () => {
    expect(
      parseServiceFiscalForm(
        form({
          fiscalNationalCode: '06.01.01',
          fiscalNbs: '1.2602.10.00',
          fiscalMunicipalCode: '0601-01',
          fiscalIbsCbsCst: '200',
          fiscalClassification: '200001',
        }),
      ),
    ).toEqual({
      service: { nationalCode: '060101', nbs: '126021000', municipalCode: '060101' },
      ibsCbs: { cst: '200', classification: '200001' },
    })
  })

  it.each([
    [{ fiscalNationalCode: '0601' }, 'O código de tributação nacional tem 6 dígitos'],
    [{ fiscalNbs: '1' }, 'O código NBS tem 9 dígitos'],
    [{ fiscalMunicipalCode: 'x'.repeat(21) }, 'O código municipal tem até 20 caracteres'],
    [{ fiscalIbsCbsCst: '1' }, 'O CST do IBS/CBS tem 3 dígitos'],
    [{ fiscalClassification: '1' }, 'A classificação tributária tem 6 dígitos'],
  ])('refuses %o', (values, error) => {
    expect(parseServiceFiscalForm(form(values))).toBe(error)
  })
})

describe('ncmRequiredError', () => {
  it('requires the NCM once the company issues goods invoices', () => {
    expect(ncmRequiredError(null, true, null)).toBe(NCM_REQUIRED_ERROR)
  })

  it('accepts the NCM the product base knows for the barcode', () => {
    expect(ncmRequiredError(null, true, '73181500')).toBeNull()
  })

  it('accepts a typed NCM, and any product while no unit issues invoices', () => {
    expect(ncmRequiredError('73181500', true, null)).toBeNull()
    expect(ncmRequiredError(null, false, null)).toBeNull()
  })

  it('lets a product without NCM be saved inactive, out of sale', () => {
    expect(ncmRequiredError(null, true, null, false)).toBeNull()
    expect(ncmRequiredError(null, true, null, true)).toBe(NCM_REQUIRED_ERROR)
  })
})

describe('productFiscalMode', () => {
  it('hides the section from stores that issue no goods invoice and for base products', () => {
    expect(productFiscalMode({ invoicesGoods: false, knownInBase: false })).toBe('hidden')
    expect(productFiscalMode({ invoicesGoods: true, knownInBase: true })).toBe('hidden')
  })

  it('shows only the identification otherwise, since the rule derives the taxation', () => {
    expect(productFiscalMode({ invoicesGoods: true, knownInBase: false })).toBe('identification')
  })
})

describe('fiscalFieldsForMode', () => {
  const existing = {
    ncm: '84713012',
    cest: null,
    fiscal: { cfop: '5405', origin: '1' as const, icms: { code: '500' } },
  }
  const typed = {
    ncm: '32081010',
    cest: '1000100',
    fiscal: { cfop: '5102', origin: '2' as const, taxUnit: { unit: 'L', factor: 2 } },
  }

  it('keeps the stored data when the section is hidden', () => {
    expect(fiscalFieldsForMode('hidden', typed, existing)).toBe(existing)
  })

  it('takes only the identification and keeps the rest of the stored data', () => {
    expect(fiscalFieldsForMode('identification', typed, existing)).toEqual({
      ncm: '32081010',
      cest: '1000100',
      fiscal: {
        cfop: '5405',
        icms: { code: '500' },
        origin: '2',
        taxUnit: { unit: 'L', factor: 2 },
      },
    })
    expect(
      fiscalFieldsForMode(
        'identification',
        { ncm: null, cest: null, fiscal: null },
        { ncm: null, cest: null, fiscal: null },
      ),
    ).toEqual({ ncm: null, cest: null, fiscal: null })
  })
})
