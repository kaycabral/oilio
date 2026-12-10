import {
  IE_INDICATORS,
  isValidStateRegistration,
  NFCE_ENVIRONMENTS,
  NFE_CONTINGENCIES,
  type IeIndicator,
  type NfceEnvironment,
  type NfeContingency,
} from '@/domain'
import { isValidCnpj, isValidCpf } from '@cbrl/br/tax-id'

export type NfeSettingsInput = {
  unitId: string
  enabled: boolean
  environment: NfceEnvironment
  series: number
  nextNumber: number
}

export type NfeContingencyInput = {
  unitId: string
  type: NfeContingency | null
  reason: string | null
}

export type FiscalRecipientInput = {
  id: string | null
  taxId: string
  name: string
  stateRegistration: string | null
  ieIndicator: IeIndicator
  email: string | null
  street: string
  number: string
  complement: string | null
  district: string
  cityIbgeCode: string
  cityName: string
  state: string
  postalCode: string
}

export type NfeIssueInput = {
  orderId: string
  recipientId: string
  difal: { internalRate: number; fcpRate?: number } | null
}

export type NfeEventInput = { orderId: string; documentId: string; text: string }

export const NFE_REASON_MIN = 15
export const NFE_REASON_MAX = 255
export const NFE_CORRECTION_MAX = 1000
export const NFE_CONTINGENCY_REASON_MAX = 256

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function digits(formData: FormData, name: string): string {
  return field(formData, name).replace(/\D/g, '')
}

function isEnvironment(value: string): value is NfceEnvironment {
  return (NFCE_ENVIRONMENTS as readonly string[]).includes(value)
}

function isContingency(value: string): value is NfeContingency {
  return (NFE_CONTINGENCIES as readonly string[]).includes(value)
}

function ieIndicatorOf(value: string): IeIndicator | null {
  return IE_INDICATORS.find((indicator) => String(indicator) === value) ?? null
}

function isTaxId(value: string): boolean {
  return value.length === 11 ? isValidCpf(value) : value.length === 14 && isValidCnpj(value)
}

function between(value: string, min: number, max: number): boolean {
  return value.length >= min && value.length <= max
}

export function parseNfeSettingsForm(formData: FormData): NfeSettingsInput | string {
  const unitId = field(formData, 'unitId')
  if (!unitId) return 'Unidade não informada'
  const environment = field(formData, 'environment')
  if (!isEnvironment(environment)) return 'Ambiente inválido'
  const series = Number(field(formData, 'series'))
  if (!Number.isInteger(series) || series < 0 || series > 889) return 'Série inválida (0 a 889)'
  const nextNumber = Number(field(formData, 'nextNumber'))
  if (!Number.isInteger(nextNumber) || nextNumber < 1 || nextNumber > 999_999_999) {
    return 'Próximo número inválido'
  }
  return { unitId, enabled: formData.get('enabled') === 'on', environment, series, nextNumber }
}

export function parseNfeContingencyForm(formData: FormData): NfeContingencyInput | string {
  const unitId = field(formData, 'unitId')
  if (!unitId) return 'Unidade não informada'
  const type = field(formData, 'type')
  if (type === '' || type === 'off') return { unitId, type: null, reason: null }
  if (!isContingency(type)) return 'Contingência inválida'
  const reason = field(formData, 'reason')
  if (!between(reason, NFE_REASON_MIN, NFE_CONTINGENCY_REASON_MAX)) {
    return `Descreva o motivo com ${NFE_REASON_MIN} a ${NFE_CONTINGENCY_REASON_MAX} caracteres`
  }
  return { unitId, type, reason }
}

type RecipientAddress = Pick<
  FiscalRecipientInput,
  | 'street'
  | 'number'
  | 'complement'
  | 'district'
  | 'cityIbgeCode'
  | 'cityName'
  | 'state'
  | 'postalCode'
>

function parseAddress(formData: FormData): RecipientAddress | string {
  const street = field(formData, 'street')
  const number = field(formData, 'number') || 'S/N'
  const district = field(formData, 'district')
  if (!between(street, 1, 60) || !between(district, 1, 60)) return 'Informe rua e bairro'
  const cityIbgeCode = digits(formData, 'cityIbgeCode')
  if (cityIbgeCode.length !== 7) return 'O código IBGE do município tem 7 dígitos'
  const cityName = field(formData, 'cityName')
  if (!between(cityName, 2, 60)) return 'Informe o município'
  const state = field(formData, 'state').toUpperCase()
  if (!/^[A-Z]{2}$/.test(state)) return 'UF inválida'
  const postalCode = digits(formData, 'postalCode')
  if (postalCode.length !== 8) return 'O CEP tem 8 dígitos'
  const complement = field(formData, 'complement') || null
  return { street, number, complement, district, cityIbgeCode, cityName, state, postalCode }
}

export function parseFiscalRecipientForm(formData: FormData): FiscalRecipientInput | string {
  const taxId = digits(formData, 'taxId')
  if (!isTaxId(taxId)) return 'CPF ou CNPJ inválido'
  const name = field(formData, 'name')
  if (!between(name, 2, 60)) return 'Informe o nome ou a razão social'
  const ieIndicator = ieIndicatorOf(field(formData, 'ieIndicator'))
  if (ieIndicator === null) return 'Indicador de IE inválido'
  const address = parseAddress(formData)
  if (typeof address === 'string') return address
  const stateRegistration = ieIndicator === 1 ? digits(formData, 'stateRegistration') : null
  if (
    stateRegistration !== null &&
    !isValidStateRegistration(stateRegistration, address.cityIbgeCode)
  ) {
    return 'Inscrição Estadual inválida para a UF do destinatário'
  }
  const email = field(formData, 'email') || null
  if (email !== null && (email.length > 60 || !email.includes('@'))) return 'E-mail inválido'
  return {
    id: field(formData, 'id') || null,
    taxId,
    name,
    stateRegistration,
    ieIndicator,
    email,
    ...address,
  }
}

function rate(formData: FormData, name: string): number | null | undefined {
  const raw = field(formData, name).replace(',', '.')
  if (raw === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null
}

export function parseNfeIssueForm(formData: FormData): NfeIssueInput | string {
  const orderId = field(formData, 'orderId')
  if (!orderId) return 'Comanda não informada'
  const recipientId = field(formData, 'recipientId')
  if (!recipientId) return 'Escolha o destinatário'
  const internalRate = rate(formData, 'difalInternalRate')
  const fcpRate = rate(formData, 'difalFcpRate')
  if (internalRate === null || fcpRate === null) return 'Alíquotas vão de 0 a 100%'
  return {
    orderId,
    recipientId,
    difal: internalRate === undefined ? null : { internalRate, fcpRate },
  }
}

function parseEvent(formData: FormData, name: string, max: number): NfeEventInput | string {
  const orderId = field(formData, 'orderId')
  const documentId = field(formData, 'documentId')
  if (!orderId || !documentId) return 'Nota não informada'
  const text = field(formData, name)
  if (!between(text, NFE_REASON_MIN, max)) {
    return `Escreva de ${NFE_REASON_MIN} a ${max} caracteres`
  }
  return { orderId, documentId, text }
}

export function parseNfeCorrectionForm(formData: FormData): NfeEventInput | string {
  return parseEvent(formData, 'correction', NFE_CORRECTION_MAX)
}

export function parseNfeCancelForm(formData: FormData): NfeEventInput | string {
  return parseEvent(formData, 'reason', NFE_REASON_MAX)
}

const MESSAGES: Record<string, string> = {
  not_allowed: 'Você não tem permissão para isso.',
  unit_not_found: 'Unidade não encontrada.',
  number_already_used: 'Esse número de NF-e já foi usado nesta série. Escolha um número maior.',
  nfce_not_configured: 'Envie o certificado e a Inscrição Estadual na seção da NFC-e antes.',
  nfe_not_configured: 'Configure a NF-e da unidade antes.',
  nfe_not_enabled: 'A emissão de NF-e não está ativada nesta unidade.',
  certificate_missing: 'Envie o certificado digital A1 da unidade (na seção da NFC-e).',
  certificate_invalid: 'Não foi possível abrir o certificado da unidade.',
  order_not_found: 'Comanda não encontrada.',
  order_not_closed: 'Feche a comanda antes de emitir a nota.',
  unit_out_of_scope: 'Você não tem acesso a esta unidade.',
  plan_required: 'A emissão de nota fiscal faz parte dos planos Pro e Max.',
  unit_not_company: 'Formalize a unidade com o CNPJ antes de emitir notas.',
  unit_without_cnpj: 'A unidade não tem CNPJ.',
  recipient_not_found: 'Destinatário não encontrado.',
  no_products: 'A NF-e lista produtos; esta comanda não tem nenhum.',
  product_without_ncm: 'Há produto sem NCM. Complete o cadastro do produto.',
  already_issued: 'Esta comanda já tem NF-e emitida.',
  document_not_found: 'Nota não encontrada.',
  document_not_authorized: 'Só uma NF-e autorizada aceita esse pedido.',
  invalid_return_items: 'Escolha produtos desta nota para devolver.',
  return_exceeds_sold: 'A devolução passa da quantidade vendida menos o que já foi devolvido.',
  nothing_to_return: 'Todos os produtos desta nota já foram devolvidos.',
  difal_rates_missing:
    'Venda para consumidor de outro estado: informe a alíquota interna do estado de destino (DIFAL).',
  tax_regime_not_supported: 'Informe o regime tributário no cadastro fiscal da unidade.',
  invalid_state_registration: 'Inscrição Estadual da unidade inválida.',
  invalid_csosn: 'CSOSN inválido no produto ou na unidade.',
  invalid_icms_cst: 'CST do ICMS inválido no produto ou na unidade.',
  invalid_ibs_cbs_cst: 'CST do IBS/CBS inválido no produto ou na unidade.',
  invalid_reason: 'Descreva o motivo com 15 a 255 caracteres.',
  invalid_correction: 'Escreva a correção com 15 a 1000 caracteres.',
  too_many_corrections: 'Esta NF-e já tem 20 cartas de correção, o máximo permitido.',
  contingency_active: 'Desligue a contingência antes de inutilizar: o SVC não inutiliza números.',
  invalid_range: 'Faixa de números inválida.',
  number_not_reached: 'Esses números ainda não foram usados. Ajuste o próximo número em vez disso.',
  number_in_use: 'Há nota emitida nessa faixa; ela não pode ser inutilizada.',
  sefaz_unavailable: 'A SEFAZ não respondeu. Tente de novo ou ative a contingência SVC.',
  service_unavailable: 'O emissor de notas está fora do ar. Tente de novo em instantes.',
}

export function nfeErrorMessage(error: string, sefazMessage?: string | null): string {
  if (error === 'rejected' || error === 'denied') {
    const prefix = error === 'denied' ? 'Uso denegado pela SEFAZ' : 'NF-e rejeitada pela SEFAZ'
    return sefazMessage ? `${prefix}: ${sefazMessage}` : `${prefix}.`
  }
  return MESSAGES[error] ?? sefazMessage ?? 'Não foi possível concluir. Tente de novo.'
}
