import { NfseDocument, NfseSettings } from '@/domain/types/fiscal'
import type { Tables } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'

export const NFSE_SETTINGS_COLUMNS =
  'unit_id, enabled, environment, municipal_registration, city_ibge_code, series, next_number, default_national_code, default_nbs, iss_rate, simples_tax_rate, special_regime, ibs_cbs, operation_code, default_ibs_cbs_cst, default_ibs_cbs_classification' as const

type NfseSettingsRow = Pick<
  Tables<'unit_nfse_settings'>,
  | 'unit_id'
  | 'enabled'
  | 'environment'
  | 'municipal_registration'
  | 'city_ibge_code'
  | 'series'
  | 'next_number'
  | 'default_national_code'
  | 'default_nbs'
  | 'iss_rate'
  | 'simples_tax_rate'
  | 'special_regime'
  | 'ibs_cbs'
  | 'operation_code'
  | 'default_ibs_cbs_cst'
  | 'default_ibs_cbs_classification'
>

export function nfseSettingsFromRow(row: NfseSettingsRow): NfseSettings {
  return NfseSettings.parse({
    unitId: row.unit_id,
    enabled: row.enabled,
    environment: row.environment,
    municipalRegistration: row.municipal_registration,
    cityIbgeCode: row.city_ibge_code,
    series: row.series,
    nextNumber: row.next_number,
    defaultNationalCode: row.default_national_code,
    defaultNbs: row.default_nbs,
    issRate: Number(row.iss_rate),
    simplesTaxRate: row.simples_tax_rate === null ? null : Number(row.simples_tax_rate),
    specialRegime: row.special_regime,
    ibsCbs: row.ibs_cbs,
    operationCode: row.operation_code,
    defaultIbsCbsCst: row.default_ibs_cbs_cst,
    defaultIbsCbsClassification: row.default_ibs_cbs_classification,
  })
}

export const NFSE_DOCUMENT_COLUMNS =
  'id, order_id, environment, series, number, status, access_key, status_message, issued_at, cancelled_at, danfse_url, replaces_id, customer_tax_id, customer_name, amount_cents, created_at' as const

type NfseDocumentRow = Pick<
  Tables<'nfse_documents'>,
  | 'id'
  | 'order_id'
  | 'environment'
  | 'series'
  | 'number'
  | 'status'
  | 'access_key'
  | 'status_message'
  | 'issued_at'
  | 'cancelled_at'
  | 'danfse_url'
  | 'replaces_id'
  | 'customer_tax_id'
  | 'customer_name'
  | 'amount_cents'
  | 'created_at'
>

export function nfseDocumentFromRow(row: NfseDocumentRow): NfseDocument {
  return NfseDocument.parse({
    id: row.id,
    orderId: row.order_id,
    environment: row.environment,
    series: row.series,
    number: row.number,
    status: row.status,
    accessKey: row.access_key,
    statusMessage: row.status_message,
    issuedAt: isoOrNull(row.issued_at),
    cancelledAt: isoOrNull(row.cancelled_at),
    danfseUrl: row.danfse_url,
    replacesId: row.replaces_id,
    customerTaxId: row.customer_tax_id,
    customerName: row.customer_name,
    amountCents: row.amount_cents,
    createdAt: iso(row.created_at),
  })
}
