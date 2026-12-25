import { FISCAL_ORIGINS, type ProductFiscal } from '@/domain'
import { cfopIcmsError, icmsCodeError, icmsStCestError } from '@/domain/utils/icms-cest'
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

function rate(formData: FormData, name: string): number | undefined | null {
  const raw = text(formData, name).replace(',', '.')
  if (raw === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null
}

function isOrigin(value: string): value is (typeof FISCAL_ORIGINS)[number] {
  return (FISCAL_ORIGINS as readonly string[]).includes(value)
}

function compact<T extends object>(value: T): T | undefined {
  return Object.values(value).some((entry) => entry !== undefined) ? value : undefined
}

type Codes = Pick<ProductFiscal, 'origin' | 'cfop'> & { ncm: string | null; cest: string | null }

function parseCodes(formData: FormData): Codes | string {
  const ncm = digits(formData, 'ncm') || null
  if (ncm !== null && ncm.length !== 8) return 'O NCM tem 8 dígitos'
  const typedCest = digits(formData, 'cest') || null
  if (typedCest !== null && typedCest.length !== 7) return 'O CEST tem 7 dígitos'
  const cest = typedCest ?? cestForNcm(ncm)
  const origin = text(formData, 'fiscalOrigin')
  if (origin !== '' && !isOrigin(origin)) return 'Origem da mercadoria vai de 0 a 8'
  const cfop = digits(formData, 'fiscalCfop')
  if (cfop !== '' && cfop.length !== 4) return 'O CFOP tem 4 dígitos'
  return { ncm, cest, origin: origin === '' ? undefined : origin, cfop: cfop || undefined }
}

function parseTaxes(
  formData: FormData,
): Pick<ProductFiscal, 'icms' | 'pisCofins' | 'ibsCbs'> | string {
  const icmsCode = digits(formData, 'fiscalIcmsCode')
  if (icmsCode !== '' && icmsCode.length !== 2 && icmsCode.length !== 3) {
    return 'Informe o CST (2 dígitos) ou o CSOSN (3 dígitos) do ICMS'
  }
  const icmsRate = rate(formData, 'fiscalIcmsRate')
  if (icmsRate === null) return 'Alíquota do ICMS vai de 0 a 100%'
  const pisCofinsCst = digits(formData, 'fiscalPisCofinsCst')
  if (pisCofinsCst !== '' && pisCofinsCst.length !== 2) return 'O CST de PIS/COFINS tem 2 dígitos'
  const ibsCbsCst = digits(formData, 'fiscalIbsCbsCst')
  if (ibsCbsCst !== '' && ibsCbsCst.length !== 3) return 'O CST do IBS/CBS tem 3 dígitos'
  const classification = digits(formData, 'fiscalClassification')
  if (classification !== '' && classification.length !== 6) {
    return 'A classificação tributária tem 6 dígitos'
  }
  return {
    icms: compact({ code: icmsCode || undefined, rate: icmsRate }),
    pisCofins: compact({ cst: pisCofinsCst || undefined }),
    ibsCbs: compact({ cst: ibsCbsCst || undefined, classification: classification || undefined }),
  }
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

function parseDifal(formData: FormData): ProductFiscal['difal'] | string {
  const internalRate = rate(formData, 'fiscalDifalRate')
  const fcpRate = rate(formData, 'fiscalDifalFcp')
  if (internalRate === null || fcpRate === null) return 'Alíquotas do DIFAL vão de 0 a 100%'
  return compact({ internalRate, fcpRate })
}

export function parseProductFiscalForm(formData: FormData): ProductFiscalFields | string {
  const codes = parseCodes(formData)
  if (typeof codes === 'string') return codes
  const taxes = parseTaxes(formData)
  if (typeof taxes === 'string') return taxes
  const taxUnit = parseTaxUnit(formData)
  if (typeof taxUnit === 'string') return taxUnit
  const difal = parseDifal(formData)
  if (typeof difal === 'string') return difal
  const { ncm, cest, ...rest } = codes
  const stError =
    icmsCodeError(taxes.icms?.code) ??
    cfopIcmsError(rest.cfop, taxes.icms?.code) ??
    icmsStCestError(taxes.icms?.code, cest)
  if (stError) return stError
  const fiscal = compact<ProductFiscal>({ ...rest, ...taxes, taxUnit, difal })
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

export type ProductFiscalMode = 'hidden' | 'identification' | 'full'

/**
 * @remarks Who owns a product's fiscal data (#568): the base owns it when the GTIN has an NCM
 * there, so the store never sees it; a store that issues no goods invoice does not need it; with
 * derived taxation on, the store only identifies the product and the rule does the rest.
 */
export function productFiscalMode(input: {
  invoicesGoods: boolean
  knownInBase: boolean
  derivesTaxation: boolean
}): ProductFiscalMode {
  if (!input.invoicesGoods || input.knownInBase) return 'hidden'
  return input.derivesTaxation ? 'identification' : 'full'
}

function withoutEmpty(fiscal: ProductFiscal): ProductFiscal | null {
  return Object.values(fiscal).some((entry) => entry !== undefined) ? fiscal : null
}

/**
 * @remarks Applies only what the mode shows, so a hidden section never wipes the stored fiscal
 * data, which keeps being used at issue time while the derived taxation is off.
 */
export function fiscalFieldsForMode(
  mode: ProductFiscalMode,
  parsed: ProductFiscalFields,
  existing: ProductFiscalFields,
): ProductFiscalFields {
  if (mode === 'full') return parsed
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
