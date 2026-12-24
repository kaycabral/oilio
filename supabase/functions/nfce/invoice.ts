import {
  type ConsumerInvoice,
  IBS_CBS_RATES_2026,
  type IbsCbs,
  type Icms,
  isValidStateRegistration,
  type Item,
  type PaymentMethod,
  type PisCofins,
  type TaxRegime,
  taxSituation,
} from '@cbrl/dfe'

/** What `public.nfce_reserve` returns. */
export interface Reservation {
  readonly documentId: string
  readonly pendingAccessKey: string | null
  readonly environment: 'homologation' | 'production'
  readonly series: number
  readonly number: number
  readonly buyerTaxId: string | null
  readonly buyerName?: string | null
  readonly unit: {
    readonly id: string
    readonly name: string
    readonly address: {
      readonly postalCode: string
      readonly state: string
      readonly city: string
      readonly neighborhood: string
      readonly street: string
      readonly number?: string | null
      readonly complement?: string | null
    }
    readonly fiscal: {
      readonly taxId?: string
      readonly companyProfile?: { readonly taxRegime?: string }
    }
    readonly taxIdentity: { readonly legalName?: string; readonly tradeName?: string | null } | null
  }
  readonly settings: {
    readonly stateRegistration: string
    readonly cityIbgeCode: string
    readonly cscId: string | null
    readonly defaultCfop: string
    readonly defaultCsosn: string
    readonly defaultPisCofinsCst: string
    readonly defaultIcmsCst: string
    readonly defaultIcmsRate: number
    readonly defaultPisRate: number
    readonly defaultCofinsRate: number
    readonly defaultIbsCbsCst: string
    readonly defaultIbsCbsClassification: string
    readonly simplesIbsCbs: boolean
    readonly buyerIdThresholdCents?: number
    readonly offlineContingency?: boolean
  }
  readonly order: {
    readonly id: string
    readonly closedAt: string
    readonly paymentMethod: 'cash' | 'credit_card' | 'debit_card' | 'pix' | null
    readonly payments?: readonly { readonly method: string; readonly amountCents: number }[] | null
    readonly cashReceivedCents?: number | null
    readonly invoiceNote?: string | null
    readonly discountCents: number
    readonly subtotalCents: number
    readonly items: readonly ReservedItem[]
  }
}

export interface ReservedItem {
  readonly kind: 'product' | 'service'
  readonly refId: string
  readonly name: string
  readonly quantity: number
  readonly measureUnit: string | null
  readonly unitPriceCents: number
  readonly sku: string | null
  readonly code: string
  readonly gtin14: string | null
  readonly ncm: string | null
  readonly cest: string | null
  readonly fiscal: ProductFiscal | null
}

/** `catalog_items.fiscal`: the product's own taxation; omitted fields use the unit's defaults. */
export interface ProductFiscal {
  readonly origin?: string
  readonly cfop?: string
  readonly icms?: {
    readonly code?: string
    readonly rate?: number
    readonly baseReduction?: number
  }
  readonly pisCofins?: {
    readonly cst?: string
    readonly pisRate?: number
    readonly cofinsRate?: number
  }
  readonly ibsCbs?: { readonly cst?: string; readonly classification?: string }
  readonly taxUnit?: { readonly unit: string; readonly factor: number }
  readonly difal?: { readonly internalRate?: number; readonly fcpRate?: number }
}

type Settings = Reservation['settings']

export class InvoiceInputError extends Error {
  override name = 'InvoiceInputError'
}

export const PAYMENT_METHODS: Readonly<Record<string, PaymentMethod>> = {
  cash: '01',
  credit_card: '03',
  debit_card: '04',
  pix: '17',
}

export const TAX_REGIMES: Readonly<Record<string, TaxRegime>> = {
  simples_nacional: 1,
  mei: 4,
  other: 3,
}

const PIS_COFINS_WITH_RATE = new Set(['01', '02'])

/**
 * Maps a reserved order to the NFC-e input. Only products go into an NFC-e
 * (services belong to NFS-e). The order discount is shared by every line in
 * proportion to its amount, so the products carry their own share.
 */
export function toConsumerInvoice(reservation: Reservation, issuedAt: Date): ConsumerInvoice {
  const { unit, settings, order } = reservation
  const cnpj = digits(unit.fiscal.taxId)
  if (cnpj.length !== 14) throw new InvoiceInputError('unit_without_cnpj')

  const taxRegime = TAX_REGIMES[unit.fiscal.companyProfile?.taxRegime ?? '']
  if (!taxRegime) throw new InvoiceInputError('tax_regime_not_supported')

  const state = unit.address.state.toUpperCase()
  if (!isValidStateRegistration(state, settings.stateRegistration)) {
    throw new InvoiceInputError('invalid_state_registration')
  }

  if (!order.paymentMethod || !PAYMENT_METHODS[order.paymentMethod]) {
    throw new InvoiceInputError('payment_method_missing')
  }

  const products = order.items.filter((item) => item.kind === 'product')
  if (products.length === 0) throw new InvoiceInputError('no_products')

  const discounts = productDiscounts(order.items, order.discountCents, order.subtotalCents)
  const items: Item[] = products.map((item, index) => {
    if (!item.ncm) throw new InvoiceInputError('product_without_ncm')
    const fiscal = item.fiscal ?? {}
    const simples = taxRegime !== 3
    const ibsCbs = itemIbsCbs(fiscal, settings, taxRegime)
    const icms = itemIcms(fiscal, settings, simples)
    if (requiresCest(icms) && !item.cest) throw new InvoiceInputError('st_item_without_cest')
    return {
      code: (item.sku?.trim() || item.code).slice(0, 60),
      description: item.name.slice(0, 120),
      gtin: gtin(item.gtin14),
      ncm: item.ncm,
      cest: item.cest ?? undefined,
      cfop: fiscal.cfop ?? settings.defaultCfop,
      unit: (item.measureUnit ?? 'UN').toUpperCase().slice(0, 6),
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      discountCents: discounts[index],
      taxUnit: taxUnit(fiscal, item.quantity),
      icms,
      pis: pisCofins(fiscal, settings, 'pis'),
      cofins: pisCofins(fiscal, settings, 'cofins'),
      ibsCbs,
      simplesActivity: simples && ibsCbs ? '01' : undefined,
    }
  })

  const totalCents = items.reduce(
    (sum, item) =>
      sum + Math.round(item.quantity * item.unitPriceCents) - (item.discountCents ?? 0),
    0,
  )
  const threshold = settings.buyerIdThresholdCents
  if (!reservation.buyerTaxId && threshold !== undefined && totalCents > threshold) {
    throw new InvoiceInputError('buyer_required')
  }

  return {
    issuer: {
      cnpj,
      legalName: (unit.taxIdentity?.legalName ?? unit.name).slice(0, 60),
      tradeName: unit.taxIdentity?.tradeName?.slice(0, 60) ?? unit.name.slice(0, 60),
      stateRegistration: settings.stateRegistration,
      taxRegime,
      address: {
        street: unit.address.street.slice(0, 60),
        number: unit.address.number?.trim() || 'S/N',
        complement: unit.address.complement?.trim() || undefined,
        district: unit.address.neighborhood.slice(0, 60),
        cityCode: settings.cityIbgeCode,
        cityName: unit.address.city.slice(0, 60),
        state,
        postalCode: digits(unit.address.postalCode),
      },
    },
    buyer: reservation.buyerTaxId
      ? {
          taxId: reservation.buyerTaxId,
          ...(reservation.buyerName ? { name: reservation.buyerName } : {}),
        }
      : undefined,
    series: reservation.series,
    number: reservation.number,
    issuedAt,
    items,
    ...invoicePayments(order, totalCents),
    additionalInfo: order.invoiceNote?.trim().slice(0, 500) || undefined,
  }
}

/**
 * `detPag` per method, fitted to the invoice total (the order total may
 * include services, which are not on the NFC-e: the difference comes off the
 * last payments). Cash carries what was handed over, so `vPag` is the amount
 * received and `vTroco` the change.
 */
export function invoicePayments(
  order: Reservation['order'],
  totalCents: number,
): { payments: ConsumerInvoice['payments']; changeCents?: number } {
  const listed = (order.payments ?? []).filter(
    (p) => p.amountCents > 0 && PAYMENT_METHODS[p.method],
  )
  const source =
    listed.length > 0 ? listed : [{ method: order.paymentMethod ?? '', amountCents: totalCents }]
  let excess = source.reduce((sum, p) => sum + p.amountCents, 0) - totalCents
  const fitted: { method: string; amountCents: number }[] = []
  for (const payment of [...source].reverse()) {
    const cut = Math.max(0, Math.min(excess, payment.amountCents))
    excess -= cut
    if (payment.amountCents - cut > 0) {
      fitted.unshift({ method: payment.method, amountCents: payment.amountCents - cut })
    }
  }
  if (excess < 0 && fitted.length > 0) fitted[fitted.length - 1].amountCents -= excess
  if (fitted.length === 0) fitted.push({ method: source[0].method, amountCents: totalCents })
  const cash = fitted.find((p) => p.method === 'cash')
  const change =
    cash && order.cashReceivedCents != null ? order.cashReceivedCents - cash.amountCents : 0
  if (cash && change > 0) cash.amountCents += change
  return {
    payments: fitted.map((p) => ({
      method: PAYMENT_METHODS[p.method],
      amountCents: p.amountCents,
    })),
    ...(change > 0 ? { changeCents: change } : {}),
  }
}

/**
 * Each product's share of the order discount, by largest remainder so the
 * shares add up exactly to the products' part of the discount.
 */
export function productDiscounts(
  items: readonly ReservedItem[],
  discountCents: number,
  subtotalCents: number,
): number[] {
  const products = items.filter((item) => item.kind === 'product')
  const gross = products.map((item) => Math.round(item.quantity * item.unitPriceCents))
  if (discountCents <= 0 || subtotalCents <= 0) return gross.map(() => 0)

  const exact = gross.map((amount) => (discountCents * amount) / subtotalCents)
  const shares = exact.map(Math.floor)
  const target = Math.min(
    Math.round(exact.reduce((sum, value) => sum + value, 0)),
    gross.reduce((sum, value) => sum + value, 0),
  )
  let missing = target - shares.reduce((sum, value) => sum + value, 0)
  const order = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest)
  for (const { index } of order) {
    if (missing <= 0) break
    if (shares[index] < gross[index]) {
      shares[index] += 1
      missing -= 1
    }
  }
  return shares
}

const ST_CSOSN = new Set(['201', '202', '203', '500'])
const ST_CST = new Set(['10', '30', '60', '70'])

/** SEFAZ rejects (806) an item taxed by ICMS-ST without its CEST. */
export function requiresCest(icms: Icms): boolean {
  if ('csosn' in icms) return ST_CSOSN.has(icms.csosn)
  return ST_CST.has(icms.cst)
}

/** ICMS by regime: CSOSN for Simples/MEI, CST for the regular regime. */
export function itemIcms(fiscal: ProductFiscal, settings: Settings, simples: boolean): Icms {
  const origin = Number(fiscal.origin ?? 0) as Icms['origin']
  const own = fiscal.icms?.code
  if (simples) {
    const csosn = own?.length === 3 ? own : settings.defaultCsosn
    switch (csosn) {
      case '101':
        return { origin, csosn, creditRate: fiscal.icms?.rate ?? 0 }
      case '500':
        return { origin, csosn }
      case '900':
        return { origin, csosn, rate: fiscal.icms?.rate }
      case '102':
      case '103':
      case '300':
      case '400':
        return { origin, csosn }
      default:
        throw new InvoiceInputError('invalid_csosn')
    }
  }
  const cst = own?.length === 2 ? own : settings.defaultIcmsCst
  const rate = fiscal.icms?.rate ?? Number(settings.defaultIcmsRate)
  switch (cst) {
    case '00':
      return { origin, cst, rate }
    case '20':
      return { origin, cst, rate, baseReduction: fiscal.icms?.baseReduction ?? 0 }
    case '40':
    case '41':
    case '50':
    case '60':
      return { origin, cst }
    case '90':
      return { origin, cst, rate: fiscal.icms?.rate }
    default:
      throw new InvoiceInputError('invalid_icms_cst')
  }
}

export function pisCofins(
  fiscal: ProductFiscal,
  settings: Settings,
  tax: 'pis' | 'cofins',
): PisCofins {
  const cst = fiscal.pisCofins?.cst ?? settings.defaultPisCofinsCst
  if (!PIS_COFINS_WITH_RATE.has(cst)) return { cst }
  const rate =
    tax === 'pis'
      ? (fiscal.pisCofins?.pisRate ?? Number(settings.defaultPisRate))
      : (fiscal.pisCofins?.cofinsRate ?? Number(settings.defaultCofinsRate))
  return { cst, rate }
}

/**
 * IBS/CBS: always for the regular regime (2026 test rates); for Simples/MEI only
 * when the unit opted in (NT 2026.005, mandatory later). Simples (CRT 1) also
 * sends gIBSCBS when the CST requires it, or SEFAZ rejects with cStat 1022.
 */
export function itemIbsCbs(
  fiscal: ProductFiscal,
  settings: Settings,
  taxRegime: TaxRegime,
): IbsCbs | undefined {
  const regular = taxRegime === 3
  if (!regular && !settings.simplesIbsCbs) return undefined
  const cst = fiscal.ibsCbs?.cst ?? settings.defaultIbsCbsCst
  const classification = fiscal.ibsCbs?.classification ?? settings.defaultIbsCbsClassification
  const situation = taxSituation(cst)
  if (!situation) throw new InvoiceInputError('invalid_ibs_cbs_cst')
  if (!situation.regular) return { cst, classification }
  if (regular) return { cst, classification, rates: IBS_CBS_RATES_2026 }
  return {
    cst,
    classification,
    rates: taxRegime === 1 ? IBS_CBS_RATES_2026 : undefined,
    simples: { ibsRate: IBS_CBS_RATES_2026.state, cbsRate: IBS_CBS_RATES_2026.cbs },
  }
}

/** A GTIN-14 with a leading zero is the EAN-13 printed on the product. */
export function gtin(gtin14: string | null): string | undefined {
  if (!gtin14) return undefined
  return gtin14.startsWith('0') ? gtin14.slice(1) : gtin14
}

export function digits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '')
}

/** `uTrib`/`qTrib` when the product is taxed in another unit, e.g. a box of 12 taxed per unit. */
export function taxUnit(
  fiscal: ProductFiscal,
  quantity: number,
): { unit: string; quantity: number } | undefined {
  if (!fiscal.taxUnit) return undefined
  return {
    unit: fiscal.taxUnit.unit.toUpperCase().slice(0, 6),
    quantity: Math.round(quantity * fiscal.taxUnit.factor * 10_000) / 10_000,
  }
}
