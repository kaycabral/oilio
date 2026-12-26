import { FISCAL_ORIGINS, type ProductFiscal } from '@/domain'
import { cestForNcm } from '@/features/catalog/core/cest'

export type ProductFiscalFields = {
  ncm: string | null
  cest: string | null
  fiscal: ProductFiscal | null
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function digits(formData: FormData, name: string): string {
  return text(formData, name).replace(/\D/g, '')
}

function isOrigin(value: string): value is (typeof FISCAL_ORIGINS)[number] {
  return (FISCAL_ORIGINS as readonly string[]).includes(value)
}

function compact<T extends object>(value: T): T | undefined {
  return Object.values(value).some((entry) => entry !== undefined) ? value : undefined
}

type Codes = Pick<ProductFiscal, 'origin'> & { ncm: string | null; cest: string | null }

function parseCodes(formData: FormData): Codes | string {
  const ncm = digits(formData, 'ncm') || null
  if (ncm !== null && ncm.length !== 8) return 'O NCM tem 8 dígitos'
  const typedCest = digits(formData, 'cest') || null
  if (typedCest !== null && typedCest.length !== 7) return 'O CEST tem 7 dígitos'
  const cest = typedCest ?? cestForNcm(ncm)
  const origin = text(formData, 'fiscalOrigin')
  if (origin !== '' && !isOrigin(origin)) return 'Origem da mercadoria vai de 0 a 8'
  return { ncm, cest, origin: origin === '' ? undefined : origin }
}

function parseTaxUnit(formData: FormData): ProductFiscal['taxUnit'] | string {
  const unit = text(formData, 'fiscalTaxUnit').toUpperCase()
  const factorText = text(formData, 'fiscalTaxFactor').replace(',', '.')
  if (unit === '' && factorText === '') return undefined
  if (!/^[A-Z0-9]{1,6}$/.test(unit)) return 'A unidade tributável tem até 6 letras ou números'
  const factor = Number(factorText)
  if (factorText === '' || !Number.isFinite(factor) || factor <= 0) {
    return 'Informe quantas unidades tributáveis há em cada unidade vendida'
  }
  return { unit, factor }
}

export function parseProductFiscalForm(formData: FormData): ProductFiscalFields | string {
  const codes = parseCodes(formData)
  if (typeof codes === 'string') return codes
  const taxUnit = parseTaxUnit(formData)
  if (typeof taxUnit === 'string') return taxUnit
  const { ncm, cest, ...rest } = codes
  const fiscal = compact<ProductFiscal>({ ...rest, taxUnit })
  return { ncm, cest, fiscal: fiscal ?? null }
}

export function parseServiceFiscalForm(formData: FormData): ProductFiscal | null | string {
  const nationalCode = digits(formData, 'fiscalNationalCode')
  if (nationalCode !== '' && nationalCode.length !== 6) {
    return 'O código de tributação nacional tem 6 dígitos'
  }
  const nbs = digits(formData, 'fiscalNbs')
  if (nbs !== '' && nbs.length !== 9) return 'O código NBS tem 9 dígitos'
  const municipalCode = text(formData, 'fiscalMunicipalCode').replace(/[^0-9A-Za-z]/g, '')
  if (municipalCode.length > 20) return 'O código municipal tem até 20 caracteres'
  const ibsCbsCst = digits(formData, 'fiscalIbsCbsCst')
  if (ibsCbsCst !== '' && ibsCbsCst.length !== 3) return 'O CST do IBS/CBS tem 3 dígitos'
  const classification = digits(formData, 'fiscalClassification')
  if (classification !== '' && classification.length !== 6) {
    return 'A classificação tributária tem 6 dígitos'
  }
  const fiscal = compact<ProductFiscal>({
    service: compact({
      nationalCode: nationalCode || undefined,
      nbs: nbs || undefined,
      municipalCode: municipalCode || undefined,
    }),
    ibsCbs: compact({ cst: ibsCbsCst || undefined, classification: classification || undefined }),
  })
  return fiscal ?? null
}

export const NCM_REQUIRED_ERROR =
  'Informe o NCM para vender. Sem NCM, o produto só pode ser salvo inativo.'

/**
 * @remarks Once a unit issues NFC-e or NF-e, an active product needs an NCM, unless the global
 * product base already knows the NCM for its barcode (used at issue time). Without it the product
 * can still be saved inactive, out of sale, until the NCM is filled.
 */
export function ncmRequiredError(
  ncm: string | null,
  invoicesGoods: boolean,
  knownNcm: string | null,
  active = true,
): string | null {
  if (!active || !invoicesGoods || ncm !== null || knownNcm !== null) return null
  return NCM_REQUIRED_ERROR
}

export type ProductFiscalMode = 'hidden' | 'identification'

/**
 * @remarks Who owns a product's fiscal data (#568): the base owns it when the GTIN has an NCM
 * there, so the store never sees it; a store that issues no goods invoice does not need it;
 * otherwise the store only identifies the product and the rule derives the taxation.
 */
export function productFiscalMode(input: {
  invoicesGoods: boolean
  knownInBase: boolean
}): ProductFiscalMode {
  return !input.invoicesGoods || input.knownInBase ? 'hidden' : 'identification'
}

function withoutEmpty(fiscal: ProductFiscal): ProductFiscal | null {
  return Object.values(fiscal).some((entry) => entry !== undefined) ? fiscal : null
}

/**
 * @remarks Applies only what the mode shows, so a hidden section never wipes the stored fiscal
 * data and the identification section only writes NCM, CEST, origin and tax unit.
 */
export function fiscalFieldsForMode(
  mode: ProductFiscalMode,
  parsed: ProductFiscalFields,
  existing: ProductFiscalFields,
): ProductFiscalFields {
  if (mode === 'hidden') return existing
  const { origin: _origin, taxUnit: _taxUnit, ...kept } = existing.fiscal ?? {}
  return {
    ncm: parsed.ncm,
    cest: parsed.cest,
    fiscal: withoutEmpty({
      ...kept,
      origin: parsed.fiscal?.origin,
      taxUnit: parsed.fiscal?.taxUnit,
    }),
  }
}
