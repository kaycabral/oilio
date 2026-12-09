import type { ConsumerInvoice, Item, PaymentMethod, TaxRegime } from '@cbrl/dfe'

/** What `public.nfce_reserve` returns. */
export interface Reservation {
  readonly documentId: string
  readonly pendingAccessKey: string | null
  readonly environment: 'homologation' | 'production'
  readonly series: number
  readonly number: number
  readonly buyerTaxId: string | null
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
    readonly defaultCsosn: '102' | '103' | '300' | '400'
    readonly defaultPisCofinsCst: string
  }
  readonly order: {
    readonly id: string
    readonly closedAt: string
    readonly paymentMethod: 'cash' | 'credit_card' | 'debit_card' | 'pix' | null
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
  readonly gtin14: string | null
  readonly ncm: string | null
  readonly cest: string | null
}

export class InvoiceInputError extends Error {
  override name = 'InvoiceInputError'
}

const PAYMENT_METHODS: Readonly<Record<string, PaymentMethod>> = {
  cash: '01',
  credit_card: '03',
  debit_card: '04',
  pix: '17',
}

const TAX_REGIMES: Readonly<Record<string, TaxRegime>> = {
  simples_nacional: 1,
  mei: 4,
}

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

  const method = order.paymentMethod ? PAYMENT_METHODS[order.paymentMethod] : undefined
  if (!method) throw new InvoiceInputError('payment_method_missing')

  const products = order.items.filter((item) => item.kind === 'product')
  if (products.length === 0) throw new InvoiceInputError('no_products')

  const discounts = productDiscounts(order.items, order.discountCents, order.subtotalCents)
  const items: Item[] = products.map((item, index) => {
    if (!item.ncm) throw new InvoiceInputError('product_without_ncm')
    return {
      code: (item.sku ?? item.refId).slice(0, 60),
      description: item.name.slice(0, 120),
      gtin: gtin(item.gtin14),
      ncm: item.ncm,
      cest: item.cest ?? undefined,
      cfop: settings.defaultCfop,
      unit: (item.measureUnit ?? 'UN').toUpperCase().slice(0, 6),
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      discountCents: discounts[index],
      icms: { csosn: settings.defaultCsosn },
      pis: { cst: settings.defaultPisCofinsCst },
      cofins: { cst: settings.defaultPisCofinsCst },
    }
  })

  const totalCents = items.reduce(
    (sum, item) =>
      sum + Math.round(item.quantity * item.unitPriceCents) - (item.discountCents ?? 0),
    0,
  )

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
        state: unit.address.state.toUpperCase(),
        postalCode: digits(unit.address.postalCode),
      },
    },
    buyer: reservation.buyerTaxId ? { taxId: reservation.buyerTaxId } : undefined,
    series: reservation.series,
    number: reservation.number,
    issuedAt,
    items,
    payments: [{ method, amountCents: totalCents }],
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

/** A GTIN-14 with a leading zero is the EAN-13 printed on the product. */
function gtin(gtin14: string | null): string | undefined {
  if (!gtin14) return undefined
  return gtin14.startsWith('0') ? gtin14.slice(1) : gtin14
}

function digits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '')
}
