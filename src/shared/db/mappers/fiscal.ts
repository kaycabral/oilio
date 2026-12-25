import { FiscalDocument, NfceRegistryCheck, NfceSettings } from '@/domain/types/fiscal'
import type { Tables } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'

export const NFCE_SETTINGS_COLUMNS =
  'unit_id, enabled, environment, state_registration, city_ibge_code, series, next_number, csc_id, certificate_cnpj, certificate_not_after, default_cfop, default_csosn, default_pis_cofins_cst, default_icms_cst, default_icms_rate, default_pis_rate, default_cofins_rate, default_ibs_cbs_cst, default_ibs_cbs_classification, simples_ibs_cbs, buyer_id_threshold_cents, scale_code_length, scale_value, offline_contingency, auto_issue, registry_check, derived_taxation, normal_regime' as const

type NfceSettingsRow = Pick<
  Tables<'unit_nfce_settings'>,
  | 'unit_id'
  | 'enabled'
  | 'environment'
  | 'state_registration'
  | 'city_ibge_code'
  | 'series'
  | 'next_number'
  | 'csc_id'
  | 'certificate_cnpj'
  | 'certificate_not_after'
  | 'default_cfop'
  | 'default_csosn'
  | 'default_pis_cofins_cst'
  | 'default_icms_cst'
  | 'default_icms_rate'
  | 'default_pis_rate'
  | 'default_cofins_rate'
  | 'default_ibs_cbs_cst'
  | 'default_ibs_cbs_classification'
  | 'simples_ibs_cbs'
  | 'buyer_id_threshold_cents'
  | 'scale_code_length'
  | 'scale_value'
  | 'offline_contingency'
  | 'auto_issue'
  | 'registry_check'
  | 'derived_taxation'
  | 'normal_regime'
>

export function nfceSettingsFromRow(row: NfceSettingsRow): NfceSettings {
  return NfceSettings.parse({
    unitId: row.unit_id,
    enabled: row.enabled,
    environment: row.environment,
    stateRegistration: row.state_registration,
    cityIbgeCode: row.city_ibge_code,
    series: row.series,
    nextNumber: row.next_number,
    cscId: row.csc_id,
    certificateCnpj: row.certificate_cnpj,
    certificateNotAfter: isoOrNull(row.certificate_not_after),
    defaultCfop: row.default_cfop,
    defaultCsosn: row.default_csosn,
    defaultPisCofinsCst: row.default_pis_cofins_cst,
    defaultIcmsCst: row.default_icms_cst,
    defaultIcmsRate: Number(row.default_icms_rate),
    defaultPisRate: Number(row.default_pis_rate),
    defaultCofinsRate: Number(row.default_cofins_rate),
    defaultIbsCbsCst: row.default_ibs_cbs_cst,
    defaultIbsCbsClassification: row.default_ibs_cbs_classification,
    simplesIbsCbs: row.simples_ibs_cbs,
    buyerIdThresholdCents: row.buyer_id_threshold_cents,
    scaleCodeLength: row.scale_code_length,
    scaleValue: row.scale_value,
    offlineContingency: row.offline_contingency,
    autoIssue: row.auto_issue,
    registryCheck: NfceRegistryCheck.nullable().catch(null).parse(row.registry_check),
    derivedTaxation: row.derived_taxation,
    normalRegime: row.normal_regime,
  })
}

export const FISCAL_DOCUMENT_COLUMNS =
  'id, order_id, environment, series, number, status, access_key, status_code, status_message, protocol, authorized_at, cancel_protocol, cancelled_at, total_cents, contingency_since, contingency_rejected_at, created_at' as const

type FiscalDocumentRow = Pick<
  Tables<'fiscal_documents'>,
  | 'id'
  | 'order_id'
  | 'environment'
  | 'series'
  | 'number'
  | 'status'
  | 'access_key'
  | 'status_code'
  | 'status_message'
  | 'protocol'
  | 'authorized_at'
  | 'cancel_protocol'
  | 'cancelled_at'
  | 'total_cents'
  | 'contingency_since'
  | 'contingency_rejected_at'
  | 'created_at'
>

export function fiscalDocumentFromRow(row: FiscalDocumentRow): FiscalDocument {
  return FiscalDocument.parse({
    id: row.id,
    orderId: row.order_id,
    environment: row.environment,
    series: row.series,
    number: row.number,
    status: row.status,
    accessKey: row.access_key,
    statusCode: row.status_code,
    statusMessage: row.status_message,
    protocol: row.protocol,
    authorizedAt: isoOrNull(row.authorized_at),
    cancelProtocol: row.cancel_protocol,
    cancelledAt: isoOrNull(row.cancelled_at),
    totalCents: row.total_cents,
    contingencySince: isoOrNull(row.contingency_since),
    contingencyRejectedAt: isoOrNull(row.contingency_rejected_at),
    createdAt: iso(row.created_at),
  })
}
