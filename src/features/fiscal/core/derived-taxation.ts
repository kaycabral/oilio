import type { ProductFiscal, TaxRegime } from '@/domain'
import { CHANNEL_SEGMENTS, type StRule } from '@/domain/utils/icms-st'
import { isSimplesRegime, taxDefaultsFor } from '@/features/fiscal/core/fiscal-setup'

export const DERIVED_TAXATION_RULE_VERSION = '2026-12-26'

export const NORMAL_REGIMES = ['presumido', 'real'] as const
export type NormalRegime = (typeof NORMAL_REGIMES)[number]

export const NORMAL_REGIME_LABEL: Record<NormalRegime, string> = {
  presumido: 'Lucro Presumido',
  real: 'Lucro Real',
}

export type FieldSource = 'base' | 'rule' | 'store'

export const FIELD_SOURCE_LABEL: Record<FieldSource, string> = {
  base: 'da base Oilio',
  rule: 'calculado pela regra',
  store: 'informado pela loja',
}

export type DerivationRegime = 'simples' | NormalRegime

export type DerivationInput = {
  regime: TaxRegime
  normalRegime: NormalRegime | null
  uf: string
  internalIcmsRate: number | null
  rules: readonly StRule[]
  on: string
  base: { ncm: string | null; cest: string | null; utrib: string | null } | null
  item: { ncm: string | null; cest: string | null; fiscal: ProductFiscal | null }
}

export type DerivationError = 'normal_regime_required' | 'product_without_ncm'

export type DerivationWarning = 'cest_not_listed'

export type DerivedTaxation = {
  ncm: string
  cest: string | null
  st: boolean
  warning: DerivationWarning | null
  fiscal: ProductFiscal
  sources: { ncm: FieldSource; cest: FieldSource | null; taxation: 'rule' }
}

export type DerivationResult =
  { ok: true; value: DerivedTaxation } | { ok: false; error: DerivationError }

const PIS_COFINS_RATES: Record<NormalRegime, { pisRate: number; cofinsRate: number }> = {
  presumido: { pisRate: 0.65, cofinsRate: 3 },
  real: { pisRate: 1.65, cofinsRate: 7.6 },
}

function digits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '')
}

export function derivationRegime(
  regime: TaxRegime,
  normalRegime: NormalRegime | null,
): DerivationRegime | null {
  if (isSimplesRegime(regime)) return 'simples'
  return normalRegime
}

export type StResolution =
  { kind: 'normal'; warning: DerivationWarning | null } | { kind: 'st'; cest: string }

/**
 * @remarks ST follows the item CEST, never the NCM alone (ADR 0026), so the SQL
 * twin `private.resolve_st` gives the same answer: no CEST is normal; a CEST
 * listed for the UF and the NCM on the date is ST; a CEST off that list is
 * normal with a warning on the taxation trail.
 */
export function resolveSt(
  item: { uf: string; ncm: string; cest: string | null; on: string },
  rules: readonly StRule[],
): StResolution {
  const { uf, ncm, cest, on } = item
  if (!cest) return { kind: 'normal', warning: null }
  const channel: readonly string[] = CHANNEL_SEGMENTS
  const listed = rules.some(
    (rule) =>
      rule.uf === uf &&
      rule.cest === cest &&
      rule.validFrom <= on &&
      (rule.validTo === null || rule.validTo >= on) &&
      !channel.includes(rule.segment) &&
      rule.ncmPrefixes.some((prefix) => ncm.startsWith(prefix)),
  )
  return listed ? { kind: 'st', cest } : { kind: 'normal', warning: 'cest_not_listed' }
}

/**
 * @remarks The one taxation rule (ADR 0026): identification (NCM, CEST, tax
 * unit) comes from the product base when the GTIN is known there, else from the
 * store; CFOP, CST/CSOSN, ICMS and PIS/COFINS/IBS/CBS come from the regime, the
 * UF and the ST list. DIFAL is left to `fiscal_difal_rates` at issue time.
 */
function icmsFor(regime: DerivationRegime, st: boolean, rate: number): ProductFiscal['icms'] {
  if (regime === 'simples') return { code: st ? '500' : '102' }
  if (st) return { code: '60' }
  return { code: '00', rate }
}

function pisCofinsFor(regime: DerivationRegime): ProductFiscal['pisCofins'] {
  if (regime === 'simples') return { cst: '49' }
  return { cst: '01', ...PIS_COFINS_RATES[regime] }
}

function cestSource(cest: string | null, fromBase: boolean): FieldSource | null {
  if (cest === null) return null
  return fromBase ? 'base' : 'store'
}

function taxUnitFor(
  own: ProductFiscal | null,
  utrib: string | null,
): ProductFiscal['taxUnit'] | undefined {
  if (!own?.taxUnit) return undefined
  return utrib ? { unit: utrib, factor: own.taxUnit.factor } : own.taxUnit
}

function ruleTaxation(
  regime: DerivationRegime,
  st: boolean,
  internalIcmsRate: number | null,
  item: { own: ProductFiscal | null; utrib: string | null },
): ProductFiscal {
  const { own, utrib } = item
  const defaults = taxDefaultsFor(
    regime === 'simples' ? 'simples_nacional' : 'other',
    internalIcmsRate,
  )
  const taxUnit = taxUnitFor(own, utrib)
  return {
    origin: own?.origin ?? '0',
    cfop: st ? '5405' : '5102',
    icms: icmsFor(regime, st, defaults.defaultIcmsRate),
    pisCofins: pisCofinsFor(regime),
    ibsCbs: {
      cst: defaults.defaultIbsCbsCst,
      classification: defaults.defaultIbsCbsClassification,
    },
    ...(taxUnit ? { taxUnit } : {}),
    ...(own?.service ? { service: own.service } : {}),
  }
}

/**
 * @remarks The one taxation rule (ADR 0026): identification (NCM, CEST, tax
 * unit) comes from the product base when the GTIN is known there, else from the
 * store; CFOP, CST/CSOSN, ICMS and PIS/COFINS/IBS/CBS come from the regime, the
 * UF and the ST list. DIFAL is left to `fiscal_difal_rates` at issue time.
 */
export function deriveItemTaxation(input: DerivationInput): DerivationResult {
  const regime = derivationRegime(input.regime, input.normalRegime)
  if (regime === null) return { ok: false, error: 'normal_regime_required' }
  const baseNcm = digits(input.base?.ncm)
  const ncm = baseNcm || digits(input.item.ncm)
  if (ncm.length !== 8) return { ok: false, error: 'product_without_ncm' }
  const baseCest = digits(input.base?.cest)
  const cest = baseCest || digits(input.item.cest) || null
  const resolution = resolveSt({ uf: input.uf.toUpperCase(), ncm, cest, on: input.on }, input.rules)
  const st = resolution.kind === 'st'
  const utrib = input.base?.utrib?.trim() || null
  return {
    ok: true,
    value: {
      ncm,
      cest,
      st,
      warning: resolution.kind === 'normal' ? resolution.warning : null,
      fiscal: ruleTaxation(regime, st, input.internalIcmsRate, { own: input.item.fiscal, utrib }),
      sources: {
        ncm: baseNcm ? 'base' : 'store',
        cest: cestSource(cest, baseCest !== ''),
        taxation: 'rule',
      },
    },
  }
}

export const DERIVATION_ERROR_MESSAGE: Record<DerivationError, string> = {
  normal_regime_required:
    'Informe se a empresa é do Lucro Presumido ou do Lucro Real em Configurações → Notas fiscais.',
  product_without_ncm: 'Informe o NCM do produto.',
}

export type DerivedTaxationForm = {
  unitId: string
  enabled: boolean
  normalRegime: NormalRegime | null
}

function isNormalRegime(value: string): value is NormalRegime {
  return (NORMAL_REGIMES as readonly string[]).includes(value)
}

export function parseDerivedTaxationForm(
  formData: FormData,
  regime: TaxRegime | null,
): DerivedTaxationForm | string {
  const unitId = formData.get('unitId')
  if (typeof unitId !== 'string' || unitId === '') return 'Unidade não informada'
  const enabled = formData.get('derivedTaxation') === 'on'
  const raw = formData.get('normalRegime')
  const typed = typeof raw === 'string' ? raw : ''
  if (typed !== '' && !isNormalRegime(typed)) return 'Regime tributário inválido'
  const normalRegime = typed === '' ? null : typed
  const simples = regime !== null && isSimplesRegime(regime)
  if (enabled && !simples && normalRegime === null) {
    return DERIVATION_ERROR_MESSAGE.normal_regime_required
  }
  return { unitId, enabled, normalRegime: simples ? null : normalRegime }
}
