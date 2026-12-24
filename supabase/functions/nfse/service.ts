import type { NfseEnvironment, NfseIbsCbs, NfseProvider, ServiceInvoice } from '@cbrl/dfe'

/** What `public.nfse_reserve` returns. */
export interface Reservation {
  readonly documentId: string
  readonly pendingDpsId: string | null
  readonly environment: 'homologation' | 'production'
  readonly series: number
  readonly number: number
  readonly customerTaxId: string | null
  readonly customerName?: string | null
  readonly replaces: { readonly documentId: string; readonly accessKey: string } | null
  readonly unit: {
    readonly id: string
    readonly name: string
    readonly timezone: string
    readonly fiscal: {
      readonly taxId?: string
      readonly companyProfile?: { readonly taxRegime?: string }
    }
    readonly taxIdentity: { readonly legalName?: string; readonly tradeName?: string | null } | null
  }
  readonly settings: {
    readonly municipalRegistration: string | null
    readonly cityIbgeCode: string
    readonly defaultNationalCode: string
    readonly defaultNbs: string | null
    readonly issRate: number
    readonly simplesTaxRate: number | null
    readonly specialRegime: number
    readonly ibsCbs: boolean
    readonly operationCode: string
    readonly defaultIbsCbsCst: string
    readonly defaultIbsCbsClassification: string
  }
  readonly order: {
    readonly id: string
    readonly closedAt: string
    readonly discountCents: number
    readonly subtotalCents: number
    readonly items: readonly ReservedService[]
  }
}

export interface ReservedService {
  readonly refId: string
  readonly name: string
  readonly quantity: number
  readonly unitPriceCents: number
  readonly fiscal: ServiceFiscal | null
}

/** `catalog_items.fiscal` of a service: omitted fields use the unit's defaults. */
export interface ServiceFiscal {
  readonly service?: {
    readonly nationalCode?: string
    readonly nbs?: string
    readonly municipalCode?: string
  }
  readonly ibsCbs?: { readonly cst?: string; readonly classification?: string }
}

export class ServiceInputError extends Error {
  override name = 'ServiceInputError'
}

const SIMPLES_OPTIONS: Readonly<Record<string, NfseProvider['simples']>> = {
  other: 1,
  mei: 2,
  simples_nacional: 3,
}

const SPECIAL_REGIMES = new Set([0, 1, 2, 3, 4, 5, 6, 9])
const DESCRIPTION_MAX = 2000

export const NFSE_ENVIRONMENTS: Readonly<Record<Reservation['environment'], NfseEnvironment>> = {
  homologation: 'restricted',
  production: 'production',
}

export function utcOffsetMinutes(timezone: string, at: Date): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT'
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name)
  if (!match) return 0
  const minutes = Number(match[2]) * 60 + Number(match[3])
  return match[1] === '-' ? -minutes : minutes
}

function provider(reservation: Reservation): NfseProvider {
  const regime = reservation.unit.fiscal.companyProfile?.taxRegime ?? ''
  const simples = SIMPLES_OPTIONS[regime]
  if (!simples) throw new ServiceInputError('tax_regime_not_supported')
  const taxId = (reservation.unit.fiscal.taxId ?? '').replace(/\D/g, '')
  if (taxId.length !== 14) throw new ServiceInputError('unit_tax_id_missing')
  const specialRegime = reservation.settings.specialRegime
  if (!SPECIAL_REGIMES.has(specialRegime)) throw new ServiceInputError('invalid_special_regime')
  return {
    taxId,
    name: reservation.unit.taxIdentity?.legalName ?? reservation.unit.name,
    municipalRegistration: reservation.settings.municipalRegistration ?? undefined,
    simples,
    simplesRegime: simples === 3 ? 1 : undefined,
    specialRegime: specialRegime as NfseProvider['specialRegime'],
  }
}

function single(values: readonly string[], error: string): string {
  const distinct = [...new Set(values)]
  if (distinct.length !== 1) throw new ServiceInputError(error)
  return distinct[0]
}

function lineCents(item: ReservedService): number {
  return Math.round(item.quantity * item.unitPriceCents)
}

function describe(items: readonly ReservedService[]): string {
  const text = items
    .map((item) => (item.quantity === 1 ? item.name : `${item.quantity}x ${item.name}`))
    .join(', ')
  return text.slice(0, DESCRIPTION_MAX)
}

function discountShare(reservation: Reservation, amountCents: number): number {
  const { discountCents, subtotalCents } = reservation.order
  if (discountCents <= 0 || subtotalCents <= 0) return 0
  const share = Math.round((discountCents * amountCents) / subtotalCents)
  if (share >= amountCents) throw new ServiceInputError('discount_covers_services')
  return share
}

function ibsCbs(
  reservation: Reservation,
  simples: NfseProvider['simples'],
): NfseIbsCbs | undefined {
  const settings = reservation.settings
  if (!settings.ibsCbs || simples === 2) return undefined
  const items = reservation.order.items
  return {
    operationCode: settings.operationCode,
    finalConsumer: true,
    cst: single(
      items.map((item) => item.fiscal?.ibsCbs?.cst ?? settings.defaultIbsCbsCst),
      'mixed_ibs_cbs',
    ),
    classification: single(
      items.map(
        (item) => item.fiscal?.ibsCbs?.classification ?? settings.defaultIbsCbsClassification,
      ),
      'mixed_ibs_cbs',
    ),
  }
}

const CUSTOMER_NAME_MAX = 150

function taker(
  taxId: string | null,
  name: string | null,
): { readonly taxId: string; readonly name: string } | undefined {
  if (!taxId) return undefined
  const trimmed = name?.trim() ?? ''
  if (trimmed.length < 2) throw new ServiceInputError('customer_name_missing')
  return { taxId, name: trimmed.slice(0, CUSTOMER_NAME_MAX) }
}

/**
 * Maps a reserved order to the DPS input. One DPS covers every service of the
 * order, so they must share the national service code; the order discount is
 * shared with the products in proportion to the amounts.
 */
export function toServiceInvoice(
  reservation: Reservation,
  now: Date,
  software: { readonly name: string; readonly version: string },
): ServiceInvoice {
  const settings = reservation.settings
  const items = reservation.order.items
  if (items.length === 0) throw new ServiceInputError('no_services')
  const prestador = provider(reservation)
  if (prestador.simples === 3 && settings.simplesTaxRate === null) {
    throw new ServiceInputError('simples_tax_rate_missing')
  }
  const nationalCode = single(
    items.map((item) => item.fiscal?.service?.nationalCode ?? settings.defaultNationalCode),
    'mixed_service_codes',
  )
  const nbs = items[0].fiscal?.service?.nbs ?? settings.defaultNbs ?? undefined
  const municipalCode = items[0].fiscal?.service?.municipalCode
  const amountCents = items.reduce((total, item) => total + lineCents(item), 0)
  const discount = discountShare(reservation, amountCents)
  const customer = taker(reservation.customerTaxId, reservation.customerName ?? null)

  return {
    environment: NFSE_ENVIRONMENTS[reservation.environment],
    series: String(reservation.series),
    number: reservation.number,
    issuedAt: now,
    competence: new Date(reservation.order.closedAt),
    utcOffsetMinutes: utcOffsetMinutes(reservation.unit.timezone, now),
    cityCode: settings.cityIbgeCode,
    provider: prestador,
    customer,
    service: { nationalCode, nbs, municipalCode, description: describe(items) },
    amountCents,
    unconditionalDiscountCents: discount || undefined,
    issRate: prestador.simples === 1 ? Number(settings.issRate) : undefined,
    simplesTaxRate: prestador.simples === 3 ? Number(settings.simplesTaxRate) : undefined,
    ibsCbs: ibsCbs(reservation, prestador.simples),
    software,
  }
}
