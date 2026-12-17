import {
  DifalRate,
  FiscalRecipient,
  NfeDocument,
  NfeSettings,
  ReturnedLine,
  type NfeCorrection,
} from '@/domain/types/nfe'
import type { Json, Tables } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'
import { z } from 'zod'

export const NFE_SETTINGS_COLUMNS =
  'unit_id, enabled, environment, series, next_number, contingency, contingency_reason, contingency_since' as const

type NfeSettingsRow = Pick<
  Tables<'unit_nfe_settings'>,
  | 'unit_id'
  | 'enabled'
  | 'environment'
  | 'series'
  | 'next_number'
  | 'contingency'
  | 'contingency_reason'
  | 'contingency_since'
>

export function nfeSettingsFromRow(row: NfeSettingsRow): NfeSettings {
  return NfeSettings.parse({
    unitId: row.unit_id,
    enabled: row.enabled,
    environment: row.environment,
    series: row.series,
    nextNumber: row.next_number,
    contingency: row.contingency,
    contingencyReason: row.contingency_reason,
    contingencySince: isoOrNull(row.contingency_since),
  })
}

export const FISCAL_RECIPIENT_COLUMNS =
  'id, tax_id, name, state_registration, ie_indicator, email, street, number, complement, district, city_ibge_code, city_name, state, postal_code' as const

type FiscalRecipientRow = Pick<
  Tables<'fiscal_recipients'>,
  | 'id'
  | 'tax_id'
  | 'name'
  | 'state_registration'
  | 'ie_indicator'
  | 'email'
  | 'street'
  | 'number'
  | 'complement'
  | 'district'
  | 'city_ibge_code'
  | 'city_name'
  | 'state'
  | 'postal_code'
>

export function fiscalRecipientFromRow(row: FiscalRecipientRow): FiscalRecipient {
  return FiscalRecipient.parse({
    id: row.id,
    taxId: row.tax_id,
    name: row.name,
    stateRegistration: row.state_registration,
    ieIndicator: row.ie_indicator,
    email: row.email,
    street: row.street,
    number: row.number,
    complement: row.complement,
    district: row.district,
    cityIbgeCode: row.city_ibge_code,
    cityName: row.city_name,
    state: row.state,
    postalCode: row.postal_code,
  })
}

export const NFE_DOCUMENT_COLUMNS =
  'id, order_id, purpose, returns_id, recipient, environment, series, number, status, emission_type, access_key, status_message, protocol, authorized_at, cancel_protocol, cancelled_at, total_cents, danfe_html, returned_items, created_at' as const

type NfeDocumentRow = Pick<
  Tables<'nfe_documents'>,
  | 'id'
  | 'order_id'
  | 'purpose'
  | 'returns_id'
  | 'recipient'
  | 'environment'
  | 'series'
  | 'number'
  | 'status'
  | 'emission_type'
  | 'access_key'
  | 'status_message'
  | 'protocol'
  | 'authorized_at'
  | 'cancel_protocol'
  | 'cancelled_at'
  | 'total_cents'
  | 'danfe_html'
  | 'returned_items'
  | 'created_at'
>

export const NFE_EVENT_COLUMNS = 'document_id, sequence, correction, protocol, created_at' as const

type NfeEventRow = Pick<
  Tables<'nfe_events'>,
  'document_id' | 'sequence' | 'correction' | 'protocol' | 'created_at'
>

const NORMAL_EMISSION = 1

function recipientName(recipient: Json): string {
  if (typeof recipient !== 'object' || recipient === null || Array.isArray(recipient)) return ''
  const name = recipient.name
  return typeof name === 'string' ? name : ''
}

function returnedLines(value: Json | null): ReturnedLine[] {
  const parsed = z.array(ReturnedLine).safeParse(value)
  return parsed.success ? parsed.data : []
}

export const DIFAL_STATE_COLUMNS = 'state, internal_rate, fcp_rate' as const

type DifalRow = { state: string; internal_rate: number; fcp_rate: number }

export function difalRatesFrom(defaults: DifalRow[], custom: DifalRow[]): DifalRate[] {
  return defaults.map((row) => {
    const own = custom.find((entry) => entry.state === row.state)
    const source = own ?? row
    return DifalRate.parse({
      state: row.state,
      internalRate: Number(source.internal_rate),
      fcpRate: Number(source.fcp_rate),
      custom: own !== undefined,
    })
  })
}

export function nfeDocumentFromRow(row: NfeDocumentRow, events: NfeEventRow[]): NfeDocument {
  const corrections: NfeCorrection[] = events
    .filter((event) => event.document_id === row.id)
    .map((event) => ({
      sequence: event.sequence,
      correction: event.correction,
      protocol: event.protocol,
      createdAt: iso(event.created_at),
    }))
    .sort((a, b) => a.sequence - b.sequence)
  return NfeDocument.parse({
    id: row.id,
    orderId: row.order_id,
    purpose: row.purpose,
    returnsId: row.returns_id,
    recipientName: recipientName(row.recipient),
    environment: row.environment,
    series: row.series,
    number: row.number,
    status: row.status,
    contingency: row.emission_type !== null && row.emission_type !== NORMAL_EMISSION,
    accessKey: row.access_key,
    statusMessage: row.status_message,
    protocol: row.protocol,
    authorizedAt: isoOrNull(row.authorized_at),
    cancelProtocol: row.cancel_protocol,
    cancelledAt: isoOrNull(row.cancelled_at),
    totalCents: row.total_cents,
    hasDanfe: row.danfe_html !== null,
    corrections,
    returnedItems: returnedLines(row.returned_items),
    createdAt: iso(row.created_at),
  })
}
