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
  it('keeps the product DIFAL override', () => {
    const parsed = parseProductFiscalForm(form({ fiscalDifalRate: '20', fiscalDifalFcp: '2' }))
    expect(typeof parsed === 'object' && parsed.fiscal?.difal).toEqual({
      internalRate: 20,
      fcpRate: 2,
    })
  })

  it('keeps nothing when every field is blank, so the unit defaults apply', () => {
    expect(parseProductFiscalForm(form({}))).toEqual({ ncm: null, cest: null, fiscal: null })
  })

  it('reads the product taxation', () => {
    expect(
      parseProductFiscalForm(
        form({
          cest: '10.001.00',
          fiscalOrigin: '1',
          fiscalCfop: '5.405',
          fiscalIcmsCode: '60',
          fiscalIcmsRate: '',
          fiscalPisCofinsCst: '04',
          fiscalIbsCbsCst: '000',
          fiscalClassification: '000001',
        }),
      ),
    ).toEqual({
      ncm: null,
      cest: '1000100',
      fiscal: {
        origin: '1',
        cfop: '5405',
        icms: { code: '60' },
        pisCofins: { cst: '04' },
        ibsCbs: { cst: '000', classification: '000001' },
      },
    })
  })

  it('accepts a decimal comma in the ICMS rate', () => {
    expect(parseProductFiscalForm(form({ fiscalIcmsCode: '00', fiscalIcmsRate: '20,5' }))).toEqual({
      ncm: null,
      cest: null,
      fiscal: { icms: { code: '00', rate: 20.5 } },
    })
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
    [{ fiscalCfop: '51' }, 'O CFOP tem 4 dígitos'],
    [{ fiscalIcmsCode: '1' }, 'Informe o CST (2 dígitos) ou o CSOSN (3 dígitos) do ICMS'],
    [{ fiscalIcmsCode: '999' }, 'CSOSN/CST do ICMS 999 não existe.'],
    [
      { fiscalCfop: '5405', fiscalIcmsCode: '102' },
      'CFOP 5405 é de substituição tributária: use CSOSN 500 ou CST 60.',
    ],
    [{ fiscalIcmsRate: '120' }, 'Alíquota do ICMS vai de 0 a 100%'],
    [{ fiscalPisCofinsCst: '1' }, 'O CST de PIS/COFINS tem 2 dígitos'],
    [{ fiscalIbsCbsCst: '00' }, 'O CST do IBS/CBS tem 3 dígitos'],
    [{ fiscalClassification: '1' }, 'A classificação tributária tem 6 dígitos'],
    [{ fiscalDifalRate: '120' }, 'Alíquotas do DIFAL vão de 0 a 100%'],
    [
      { fiscalIcmsCode: '500' },
      'Produto com substituição tributária (CSOSN 500) precisa do CEST de 7 dígitos.',
    ],
    [
      { fiscalIcmsCode: '60' },
      'Produto com substituição tributária (CST 60) precisa do CEST de 7 dígitos.',
    ],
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
    expect(
      productFiscalMode({ invoicesGoods: false, knownInBase: false, derivesTaxation: true }),
    ).toBe('hidden')
    expect(
      productFiscalMode({ invoicesGoods: true, knownInBase: true, derivesTaxation: false }),
    ).toBe('hidden')
  })

  it('shows only identification when the taxation is derived, everything otherwise', () => {
    expect(
      productFiscalMode({ invoicesGoods: true, knownInBase: false, derivesTaxation: true }),
    ).toBe('identification')
    expect(
      productFiscalMode({ invoicesGoods: true, knownInBase: false, derivesTaxation: false }),
    ).toBe('full')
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

  it('keeps the stored data when the section is hidden and takes the form when full', () => {
    expect(fiscalFieldsForMode('hidden', typed, existing)).toBe(existing)
    expect(fiscalFieldsForMode('full', typed, existing)).toBe(typed)
  })

  it('takes only the identification and keeps the stored taxation', () => {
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
