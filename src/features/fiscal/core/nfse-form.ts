import { NFSE_SPECIAL_REGIMES } from '@/domain'
import { FISCAL_FUNCTION_TIMEOUT_MESSAGE } from '@/features/fiscal/core/fiscal-function'

export type NfseSettingsInput = {
  unitId: string
  enabled: boolean
  municipalRegistration: string | null
  cityIbgeCode: string
  series: number
  nextNumber: number
  defaultNationalCode: string | null
  defaultNbs: string | null
  issRate: number
  simplesTaxRate: number | null
  specialRegime: number
  ibsCbs: boolean
  operationCode: string
  defaultIbsCbsCst: string
  defaultIbsCbsClassification: string
}

export type NfseCancelInput = {
  orderId: string
  documentId: string
  reason: 1 | 2 | 9
  description: string
}

export const NFSE_REASON_MIN = 15
export const NFSE_REASON_MAX = 255

export const NFSE_CANCEL_REASONS = [
  { code: 1, label: 'Erro na emissão' },
  { code: 2, label: 'Serviço não prestado' },
  { code: 9, label: 'Outros' },
] as const

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function digits(formData: FormData, name: string): string {
  return field(formData, name).replace(/\D/g, '')
}

function decimal(formData: FormData, name: string): number | null | undefined {
  const raw = field(formData, name).replace(',', '.')
  if (raw === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : null
}

function isSpecialRegime(value: number): boolean {
  return (NFSE_SPECIAL_REGIMES as readonly number[]).includes(value)
}

type Numbering = Pick<
  NfseSettingsInput,
  'unitId' | 'municipalRegistration' | 'cityIbgeCode' | 'series' | 'nextNumber'
>

function parseNumbering(formData: FormData): Numbering | string {
  const unitId = field(formData, 'unitId')
  if (!unitId) return 'Unidade não informada'
  const municipalRegistration = field(formData, 'municipalRegistration').replace(
    /[^0-9A-Za-z]/g,
    '',
  )
  if (municipalRegistration.length > 15) return 'Inscrição Municipal inválida'
  const cityIbgeCode = digits(formData, 'cityIbgeCode')
  if (cityIbgeCode.length !== 7) return 'O código IBGE do município tem 7 dígitos'
  const series = Number(field(formData, 'series'))
  if (!Number.isInteger(series) || series < 1 || series > 99_999) return 'Série inválida'
  const nextNumber = Number(field(formData, 'nextNumber'))
  if (!Number.isInteger(nextNumber) || nextNumber < 1 || nextNumber > 999_999_999) {
    return 'Próximo número inválido'
  }
  return {
    unitId,
    municipalRegistration: municipalRegistration || null,
    cityIbgeCode,
    series,
    nextNumber,
  }
}

type Taxes = Omit<NfseSettingsInput, keyof Numbering | 'enabled'>

function parseCodes(
  formData: FormData,
): Pick<Taxes, 'defaultNationalCode' | 'defaultNbs' | 'specialRegime'> | string {
  const defaultNationalCode = digits(formData, 'defaultNationalCode')
  if (defaultNationalCode !== '' && defaultNationalCode.length !== 6) {
    return 'O código de tributação nacional tem 6 dígitos'
  }
  const defaultNbs = digits(formData, 'defaultNbs')
  if (defaultNbs !== '' && defaultNbs.length !== 9) return 'O código NBS tem 9 dígitos'
  const specialRegime = Number(field(formData, 'specialRegime') || '0')
  if (!isSpecialRegime(specialRegime)) return 'Regime especial inválido'
  return {
    defaultNationalCode: defaultNationalCode || null,
    defaultNbs: defaultNbs || null,
    specialRegime,
  }
}

function parseRates(formData: FormData): Pick<Taxes, 'issRate' | 'simplesTaxRate'> | string {
  const issRate = decimal(formData, 'issRate')
  if (issRate === null || (issRate ?? 0) > 5) return 'A alíquota do ISS vai de 0 a 5%'
  const simplesTaxRate = decimal(formData, 'simplesTaxRate')
  if (simplesTaxRate === null || (simplesTaxRate ?? 0) > 100) {
    return 'A alíquota do Simples vai de 0 a 100%'
  }
  return { issRate: issRate ?? 0, simplesTaxRate: simplesTaxRate ?? null }
}

function parseIbsCbs(
  formData: FormData,
): Pick<Taxes, 'operationCode' | 'defaultIbsCbsCst' | 'defaultIbsCbsClassification'> | string {
  const operationCode = digits(formData, 'operationCode')
  if (operationCode.length !== 6) return 'O indicador da operação (cIndOp) tem 6 dígitos'
  const defaultIbsCbsCst = digits(formData, 'defaultIbsCbsCst')
  if (defaultIbsCbsCst.length !== 3) return 'O CST do IBS/CBS tem 3 dígitos'
  const defaultIbsCbsClassification = digits(formData, 'defaultIbsCbsClassification')
  if (defaultIbsCbsClassification.length !== 6) return 'A classificação tributária tem 6 dígitos'
  return { operationCode, defaultIbsCbsCst, defaultIbsCbsClassification }
}

export function parseNfseSettingsForm(formData: FormData): NfseSettingsInput | string {
  const numbering = parseNumbering(formData)
  if (typeof numbering === 'string') return numbering
  const codes = parseCodes(formData)
  if (typeof codes === 'string') return codes
  const rates = parseRates(formData)
  if (typeof rates === 'string') return rates
  const ibsCbs = parseIbsCbs(formData)
  if (typeof ibsCbs === 'string') return ibsCbs
  const enabled = formData.get('enabled') === 'on'
  if (enabled && codes.defaultNationalCode === null) {
    return 'Para ativar, informe o código de tributação nacional do serviço'
  }
  return {
    ...numbering,
    ...codes,
    ...rates,
    ...ibsCbs,
    enabled,
    ibsCbs: formData.get('ibsCbs') === 'on',
  }
}

export interface NfseCustomer {
  readonly taxId: string
  readonly name: string
}

const CUSTOMER_NAME_MIN = 2
const CUSTOMER_NAME_MAX = 150

export function parseNfseCustomer(formData: FormData): NfseCustomer | null | string {
  const taxId = digits(formData, 'customerTaxId')
  if (taxId === '') return null
  if (taxId.length !== 11 && taxId.length !== 14) return 'CPF ou CNPJ inválido'
  const name = field(formData, 'customerName')
  if (name.length < CUSTOMER_NAME_MIN || name.length > CUSTOMER_NAME_MAX) {
    return 'Informe o nome ou a razão social do cliente'
  }
  return { taxId, name }
}

function validDescription(description: string): boolean {
  return description.length >= NFSE_REASON_MIN && description.length <= NFSE_REASON_MAX
}

export function parseNfseCancelForm(formData: FormData): NfseCancelInput | string {
  const orderId = field(formData, 'orderId')
  const documentId = field(formData, 'documentId')
  if (!orderId || !documentId) return 'Nota não informada'
  const reason = Number(field(formData, 'reason'))
  if (reason !== 1 && reason !== 2 && reason !== 9) return 'Escolha o motivo do cancelamento'
  const description = field(formData, 'description')
  if (!validDescription(description)) {
    return `Descreva o motivo com ${NFSE_REASON_MIN} a ${NFSE_REASON_MAX} caracteres`
  }
  return { orderId, documentId, reason, description }
}

export function parseNfseReplaceForm(formData: FormData):
  | {
      orderId: string
      documentId: string
      description: string
      customerTaxId: string | null
      customerName: string | null
    }
  | string {
  const orderId = field(formData, 'orderId')
  const documentId = field(formData, 'documentId')
  if (!orderId || !documentId) return 'Nota não informada'
  const description = field(formData, 'description')
  if (!validDescription(description)) {
    return `Descreva o motivo com ${NFSE_REASON_MIN} a ${NFSE_REASON_MAX} caracteres`
  }
  const customer = parseNfseCustomer(formData)
  if (typeof customer === 'string') return customer
  return {
    orderId,
    documentId,
    description,
    customerTaxId: customer?.taxId ?? null,
    customerName: customer?.name ?? null,
  }
}

const MESSAGES: Record<string, string> = {
  not_allowed: 'Você não tem permissão para isso.',
  unit_not_found: 'Unidade não encontrada.',
  number_already_used: 'Esse número de DPS já foi usado nesta série. Escolha um número maior.',
  order_not_found: 'Comanda não encontrada.',
  order_not_closed: 'Feche a comanda antes de emitir a nota.',
  unit_out_of_scope: 'Você não tem acesso a esta unidade.',
  plan_required: 'A emissão de nota fiscal faz parte dos planos Pro e Max.',
  nfse_not_enabled: 'A emissão de NFS-e não está ativada nesta unidade.',
  certificate_missing: 'Envie o certificado digital A1 da unidade (na seção da NFC-e).',
  certificate_invalid: 'Não foi possível abrir o certificado da unidade.',
  fiscal_environment_mismatch:
    'A emissão de notas está temporariamente indisponível. Fale com o suporte.',
  unit_not_company: 'Formalize a unidade com o CNPJ antes de emitir notas.',
  unit_tax_id_missing: 'A unidade não tem CNPJ.',
  no_services: 'A NFS-e lista serviços; esta comanda não tem nenhum.',
  already_issued: 'Esta comanda já tem NFS-e emitida.',
  document_not_found: 'Nota não encontrada.',
  document_not_issued: 'Só uma NFS-e emitida pode ser cancelada ou substituída.',
  tax_regime_not_supported: 'Informe o regime tributário no cadastro fiscal da unidade.',
  customer_name_missing: 'Informe o nome ou a razão social do cliente.',
  simples_tax_rate_missing: 'Informe a alíquota do Simples Nacional na configuração da NFS-e.',
  mixed_service_codes:
    'Os serviços desta comanda têm códigos de tributação diferentes. Emita uma comanda por código.',
  mixed_ibs_cbs: 'Os serviços desta comanda têm classificações de IBS/CBS diferentes.',
  discount_covers_services: 'O desconto da comanda cobre todo o valor dos serviços.',
  invalid_special_regime: 'Regime especial inválido.',
  invalid_reason: 'Descreva o motivo com 15 a 255 caracteres.',
  sefin_unavailable: 'A Sefin Nacional não respondeu. Tente de novo em instantes.',
  internal_error:
    'Erro inesperado no emissor de notas. Tente de novo; se continuar, fale com o suporte.',
  service_unavailable: 'O emissor de notas está fora do ar. Tente de novo em instantes.',
  timeout: FISCAL_FUNCTION_TIMEOUT_MESSAGE,
}

export function nfseErrorMessage(error: string, sefinMessage?: string | null): string {
  if (error === 'rejected' || error === 'invalid_dps') {
    return sefinMessage ? `NFS-e recusada: ${sefinMessage}` : 'NFS-e recusada.'
  }
  return MESSAGES[error] ?? 'Não foi possível concluir. Tente de novo.'
}
