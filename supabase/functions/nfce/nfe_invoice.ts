import type { Icms, Invoice, Item, Recipient } from '@cbrl/dfe'
import {
  InvoiceInputError,
  type Reservation,
  type ReservedItem,
  toConsumerInvoice,
} from './invoice.ts'

/** What `public.nfe_reserve` returns on top of the NFC-e reservation. */
export interface NfeReservation extends Reservation {
  readonly purpose: 'sale' | 'return'
  readonly returnsAccessKey: string | null
  readonly recipient: RecipientSnapshot
  readonly difal: DifalInput | null
  readonly contingency: {
    readonly type: 'svc-an' | 'svc-rs'
    readonly reason: string
    readonly since: string
  } | null
}

export interface RecipientSnapshot {
  readonly taxId: string
  readonly name: string
  readonly stateRegistration: string | null
  readonly ieIndicator: 1 | 2 | 9
  readonly email: string | null
  readonly street: string
  readonly number: string
  readonly complement: string | null
  readonly district: string
  readonly cityIbgeCode: string
  readonly cityName: string
  readonly state: string
  readonly postalCode: string
}

/** Destination state rates for DIFAL: the org's table for the state, a product override or the rates typed at issue time. */
export interface DifalInput {
  readonly internalRate: number
  readonly fcpRate?: number
}

const SOUTH_SOUTHEAST = new Set(['SP', 'RJ', 'MG', 'PR', 'SC', 'RS'])
const IMPORTED_ORIGINS = new Set([1, 2, 3, 8])

/**
 * Interstate ICMS rate (Resolução do Senado 22/1989 and 13/2012): 4% for
 * imported goods, 7% from the South/Southeast (except ES) to the other
 * regions and ES, 12% otherwise.
 */
export function interstateRate(from: string, to: string, origin: number): 4 | 7 | 12 {
  if (IMPORTED_ORIGINS.has(origin)) return 4
  return SOUTH_SOUTHEAST.has(from) && !SOUTH_SOUTHEAST.has(to) ? 7 : 12
}

/** CFOP of the operation: 5xxx inside the state, 6xxx across; a return comes in as 1202/2202. */
export function operationCfop(
  cfop: string,
  interstate: boolean,
  purpose: 'sale' | 'return',
): string {
  if (purpose === 'return') return interstate ? '2202' : '1202'
  return `${interstate ? '6' : '5'}${cfop.slice(1)}`
}

/**
 * Maps a reserved order to the NF-e input. Items, taxes and the issuer come
 * from the NFC-e mapping; the NF-e adds the recipient, the interstate CFOP and
 * rate, DIFAL for non-contributors in another state, and the return of a sale.
 */
/**
 * States whose DIFAL rates (internal rate + FCP) were checked against the
 * state's own legislation. Empty until #450: an NF-e that needs DIFAL is
 * refused rather than issued with an unverified rate. Releasing a state is a
 * reviewed code change, never a database edit.
 */
export const DIFAL_VERIFIED_STATES: ReadonlySet<string> = new Set()

export function toInvoice(
  reservation: NfeReservation,
  issuedAt: Date,
  difal: DifalInput | null,
  verifiedStates: ReadonlySet<string> = DIFAL_VERIFIED_STATES,
): Invoice {
  const isReturn = reservation.purpose === 'return'
  const order = isReturn
    ? { ...reservation.order, paymentMethod: 'cash' as const, payments: null }
    : reservation.order
  const consumer = toConsumerInvoice(
    { ...reservation, order: { ...order, cashReceivedCents: null } },
    issuedAt,
  )
  const recipient = toRecipient(reservation.recipient)
  const from = consumer.issuer.address.state
  const to = recipient.address?.state ?? from
  const interstate = from !== to
  const finalConsumer = reservation.recipient.ieIndicator === 9
  const needsDifal = interstate && finalConsumer && !isReturn
  if (needsDifal && !verifiedStates.has(to)) throw new InvoiceInputError('difal_unverified')
  const stateDifal = difal ?? reservation.difal ?? null
  const products = reservation.order.items.filter((item) => item.kind === 'product')

  const items = consumer.items.map((item, index) => {
    const itemDifal = needsDifal ? productDifal(products[index]?.fiscal, stateDifal) : null
    if (needsDifal && !itemDifal) throw new InvoiceInputError('difal_rates_missing')
    return toInvoiceItem(item, {
      from,
      to,
      interstate,
      purpose: reservation.purpose,
      difal: itemDifal,
    })
  })
  if (isReturn && !reservation.returnsAccessKey) throw new InvoiceInputError('return_without_sale')

  return {
    issuer: consumer.issuer,
    recipient,
    series: reservation.series,
    number: reservation.number,
    issuedAt,
    items,
    payments: isReturn ? [{ method: '90', amountCents: 0 }] : consumer.payments,
    operation: isReturn ? 'DEVOLUCAO DE VENDA' : 'VENDA',
    direction: isReturn ? 'in' : 'out',
    purpose: isReturn ? 4 : 1,
    references:
      isReturn && reservation.returnsAccessKey ? [reservation.returnsAccessKey] : undefined,
    finalConsumer,
  }
}

/** A product's own DIFAL rates win over the state's; typed rates win over both. */
export function productDifal(
  fiscal: ReservedItem['fiscal'] | undefined,
  state: DifalInput | null,
): DifalInput | null {
  const own = fiscal?.difal
  const internalRate = own?.internalRate ?? state?.internalRate
  if (internalRate === undefined) return null
  return { internalRate, fcpRate: own?.fcpRate ?? state?.fcpRate }
}

function toInvoiceItem(
  item: Item,
  operation: {
    from: string
    to: string
    interstate: boolean
    purpose: 'sale' | 'return'
    difal: DifalInput | null
  },
): Item {
  const cfop = operationCfop(item.cfop, operation.interstate, operation.purpose)
  if (!operation.interstate) return { ...item, cfop }
  const rate = interstateRate(operation.from, operation.to, item.icms.origin ?? 0)
  return {
    ...item,
    cfop,
    icms: withInterstateRate(item.icms, rate),
    destinationIcms: operation.difal
      ? {
          internalRate: operation.difal.internalRate,
          interstateRate: rate,
          fcpRate: operation.difal.fcpRate,
        }
      : undefined,
  }
}

function withInterstateRate(icms: Icms, rate: number): Icms {
  if ('cst' in icms && (icms.cst === '00' || icms.cst === '20')) return { ...icms, rate }
  return icms
}

function toRecipient(snapshot: RecipientSnapshot): Recipient {
  return {
    taxId: snapshot.taxId,
    name: snapshot.name.slice(0, 60),
    stateRegistrationIndicator: snapshot.ieIndicator,
    stateRegistration: snapshot.stateRegistration ?? undefined,
    email: snapshot.email ?? undefined,
    address: {
      street: snapshot.street,
      number: snapshot.number,
      complement: snapshot.complement ?? undefined,
      district: snapshot.district,
      cityCode: snapshot.cityIbgeCode,
      cityName: snapshot.cityName,
      state: snapshot.state,
      postalCode: snapshot.postalCode,
    },
  }
}
