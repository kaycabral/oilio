import { parseProductFiscalForm } from '@/features/catalog/core/product-fiscal'
import { describe, expect, it } from 'vitest'

function form(values: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

describe('parseProductFiscalForm', () => {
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

  it.each([
    [{ ncm: '2523' }, 'O NCM tem 8 dígitos'],
    [{ cest: '123' }, 'O CEST tem 7 dígitos'],
    [{ fiscalOrigin: '9' }, 'Origem da mercadoria vai de 0 a 8'],
    [{ fiscalCfop: '51' }, 'O CFOP tem 4 dígitos'],
    [{ fiscalIcmsCode: '1' }, 'Informe o CST (2 dígitos) ou o CSOSN (3 dígitos) do ICMS'],
    [{ fiscalIcmsRate: '120' }, 'Alíquota do ICMS vai de 0 a 100%'],
    [{ fiscalPisCofinsCst: '1' }, 'O CST de PIS/COFINS tem 2 dígitos'],
    [{ fiscalIbsCbsCst: '00' }, 'O CST do IBS/CBS tem 3 dígitos'],
    [{ fiscalClassification: '1' }, 'A classificação tributária tem 6 dígitos'],
  ])('refuses %o', (values, error) => {
    expect(parseProductFiscalForm(form(values))).toBe(error)
  })
})
