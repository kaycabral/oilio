import {
  isValidStateRegistration,
  NFCE_CSOSN,
  NFCE_ICMS_CST,
  type NfceCsosn,
  type NfceIcmsCst,
} from '@/domain'
import { isIcmsStCode } from '@/domain/utils/icms-cest'
import {
  isValidStateRegistrationFor,
  STATE_REGISTRATION_STATES,
  stateOfIbgeCity,
} from '@/domain/utils/state-registration'
import { FISCAL_FUNCTION_TIMEOUT_MESSAGE } from '@/features/fiscal/core/fiscal-function'

export type NfceSettingsInput = {
  unitId: string
  enabled: boolean
  stateRegistration: string
  cityIbgeCode: string
  series: number
  nextNumber: number
  cscId: string
  cscSecret: string | null
  defaultCfop: string
  defaultCsosn: NfceCsosn
  defaultPisCofinsCst: string
  defaultIcmsCst: NfceIcmsCst
  defaultIcmsRate: number
  defaultPisRate: number
  defaultCofinsRate: number
  defaultIbsCbsCst: string
  defaultIbsCbsClassification: string
  simplesIbsCbs: boolean
}

export type VoidNumbersInput = {
  unitId: string
  series: number
  firstNumber: number
  lastNumber: number
  reason: string
}

export const VOID_REASON_MIN = 15
export const VOID_REASON_MAX = 255

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function digits(value: string): string {
  return value.replace(/\D/g, '')
}

const DEFAULT_ST_ERROR =
  'O padrão da unidade não pode ser de substituição tributária: cada produto na ST precisa do próprio CEST.'

function isCsosn(value: string): value is NfceCsosn {
  return (NFCE_CSOSN as readonly string[]).includes(value)
}

function isIcmsCst(value: string): value is NfceIcmsCst {
  return (NFCE_ICMS_CST as readonly string[]).includes(value)
}

function rate(formData: FormData, name: string): number | null {
  const raw = field(formData, name).replace(',', '.')
  const value = raw === '' ? 0 : Number(raw)
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null
}

function stateRegistrationShapeError(value: string): string | null {
  if (value.length < 2 || value.length > 14) return 'Informe a Inscrição Estadual'
  if (/^0+$/.test(value)) return 'Inscrição Estadual inválida: confira os dígitos'
  return null
}

export function parseNfceSettingsForm(formData: FormData): NfceSettingsInput | string {
  const unitId = field(formData, 'unitId')
  if (!unitId) return 'Unidade não informada'

  const stateRegistration = digits(field(formData, 'stateRegistration'))
  const registrationError = stateRegistrationShapeError(stateRegistration)
  if (registrationError) return registrationError

  const cityIbgeCode = digits(field(formData, 'cityIbgeCode'))
  if (cityIbgeCode.length !== 7) return 'O código IBGE do município tem 7 dígitos'
  if (!isValidStateRegistration(stateRegistration, cityIbgeCode)) {
    return 'Inscrição Estadual inválida: confira os dígitos'
  }

  const series = Number(field(formData, 'series'))
  if (!Number.isInteger(series) || series < 0 || series > 999) return 'Série inválida'

  const nextNumber = Number(field(formData, 'nextNumber'))
  if (!Number.isInteger(nextNumber) || nextNumber < 1 || nextNumber > 999_999_999) {
    return 'Próximo número inválido'
  }

  const defaultCfop = digits(field(formData, 'defaultCfop'))
  if (defaultCfop.length !== 4) return 'CFOP inválido'

  const defaultCsosn = field(formData, 'defaultCsosn')
  if (!isCsosn(defaultCsosn)) return 'CSOSN inválido'

  const defaultPisCofinsCst = digits(field(formData, 'defaultPisCofinsCst'))
  if (defaultPisCofinsCst.length !== 2) return 'CST de PIS/COFINS inválido'

  const defaultIcmsCst = field(formData, 'defaultIcmsCst')
  if (!isIcmsCst(defaultIcmsCst)) return 'CST do ICMS inválido'
  if (isIcmsStCode(defaultCsosn) || isIcmsStCode(defaultIcmsCst)) return DEFAULT_ST_ERROR

  const defaultIcmsRate = rate(formData, 'defaultIcmsRate')
  const defaultPisRate = rate(formData, 'defaultPisRate')
  const defaultCofinsRate = rate(formData, 'defaultCofinsRate')
  if (defaultIcmsRate === null || defaultPisRate === null || defaultCofinsRate === null) {
    return 'Alíquotas vão de 0 a 100%'
  }

  const defaultIbsCbsCst = digits(field(formData, 'defaultIbsCbsCst'))
  if (defaultIbsCbsCst.length !== 3) return 'O CST do IBS/CBS tem 3 dígitos'
  const defaultIbsCbsClassification = digits(field(formData, 'defaultIbsCbsClassification'))
  if (defaultIbsCbsClassification.length !== 6) return 'A classificação tributária tem 6 dígitos'

  const cscSecret = field(formData, 'cscSecret')
  return {
    unitId,
    enabled: formData.get('enabled') === 'on',
    stateRegistration,
    cityIbgeCode,
    series,
    nextNumber,
    cscId: field(formData, 'cscId'),
    cscSecret: cscSecret.length > 0 ? cscSecret : null,
    defaultCfop,
    defaultCsosn,
    defaultPisCofinsCst,
    defaultIcmsCst,
    defaultIcmsRate,
    defaultPisRate,
    defaultCofinsRate,
    defaultIbsCbsCst,
    defaultIbsCbsClassification,
    simplesIbsCbs: formData.get('simplesIbsCbs') === 'on',
  }
}

export function parseVoidNumbersForm(formData: FormData): VoidNumbersInput | string {
  const unitId = field(formData, 'unitId')
  if (!unitId) return 'Unidade não informada'
  const series = Number(field(formData, 'series'))
  if (!Number.isInteger(series) || series < 0 || series > 999) return 'Série inválida'
  const firstNumber = Number(field(formData, 'firstNumber'))
  const lastNumber = Number(field(formData, 'lastNumber'))
  if (!Number.isInteger(firstNumber) || !Number.isInteger(lastNumber) || firstNumber < 1) {
    return 'Informe os números a inutilizar'
  }
  if (lastNumber < firstNumber) return 'O último número não pode ser menor que o primeiro'
  const reason = field(formData, 'reason')
  if (reason.length < VOID_REASON_MIN || reason.length > VOID_REASON_MAX) {
    return `Descreva o motivo com ${VOID_REASON_MIN} a ${VOID_REASON_MAX} caracteres`
  }
  return { unitId, series, firstNumber, lastNumber, reason }
}

export type NfceRetailInput = {
  unitId: string
  buyerIdThresholdCents: number
  scaleCodeLength: 4 | 5 | 6
  scaleValue: 'price' | 'weight'
  offlineContingency: boolean
  autoIssue: boolean
}

const SCALE_CODE_LENGTH: Record<string, 4 | 5 | 6> = { '4': 4, '5': 5, '6': 6 }

function cents(value: string): number | null {
  const normalized = value.replace(/\./g, '').replace(',', '.')
  const amount = Number(normalized)
  return normalized !== '' && Number.isFinite(amount) && amount >= 0
    ? Math.round(amount * 100)
    : null
}

export function parseNfceRetailForm(formData: FormData): NfceRetailInput | string {
  const unitId = field(formData, 'unitId')
  if (!unitId) return 'Unidade não informada'
  const buyerIdThresholdCents = cents(field(formData, 'buyerIdThreshold'))
  if (buyerIdThresholdCents === null) return 'Informe o valor a partir do qual o CPF é exigido'
  const scaleCodeLength = SCALE_CODE_LENGTH[field(formData, 'scaleCodeLength')]
  if (!scaleCodeLength) return 'O código do produto na etiqueta tem 4, 5 ou 6 dígitos'
  const scaleValue = field(formData, 'scaleValue')
  if (scaleValue !== 'price' && scaleValue !== 'weight') return 'Escolha o que a etiqueta traz'
  return {
    unitId,
    buyerIdThresholdCents,
    scaleCodeLength,
    scaleValue,
    offlineContingency: formData.get('offlineContingency') === 'on',
    autoIssue: formData.get('autoIssue') === 'on',
  }
}

const MESSAGES: Record<string, string> = {
  not_allowed: 'Você não tem permissão para isso.',
  unit_not_found: 'Unidade não encontrada.',
  number_already_used: 'Esse número já foi usado nesta série. Escolha um número maior.',
  order_not_found: 'Comanda não encontrada.',
  order_not_closed: 'Feche a comanda antes de emitir a nota.',
  unit_out_of_scope: 'Você não tem acesso a esta unidade.',
  plan_required: 'A emissão de nota fiscal faz parte dos planos Pro e Max.',
  nfce_not_enabled: 'A emissão de NFC-e não está ativada nesta unidade.',
  unit_not_company: 'Formalize a unidade com o CNPJ antes de emitir notas.',
  no_products: 'A NFC-e lista produtos; esta comanda não tem nenhum.',
  product_without_ncm: 'Há produto sem NCM. Preencha o NCM no cadastro do produto.',
  item_cest_required:
    'Há produto cujo NCM tem mais de um CEST na substituição tributária da UF. Informe o CEST no cadastro do produto.',
  normal_regime_required:
    'Informe se a empresa é do Lucro Presumido ou do Lucro Real em Configurações → Notas fiscais.',
  st_item_without_cest:
    'Há produto com substituição tributária (ICMS-ST) sem CEST. Preencha o CEST no cadastro do produto.',
  already_issued: 'Esta comanda já tem NFC-e autorizada ou emitida em contingência.',
  issue_in_progress: 'A nota desta venda já está sendo emitida. Aguarde alguns segundos.',
  cancel_in_progress: 'O cancelamento desta nota já foi enviado. Aguarde alguns segundos.',
  buyer_required: 'Acima do limite da unidade, informe o CPF ou CNPJ do comprador.',
  csc_required: 'Para a contingência offline, cadastre o CSC da unidade.',
  document_not_in_contingency: 'Esta nota não está em contingência.',
  unit_without_cnpj: 'A unidade não tem CNPJ.',
  tax_regime_not_supported: 'Informe o regime tributário no cadastro fiscal da unidade.',
  invalid_state_registration: 'Inscrição Estadual inválida para o estado da unidade.',
  invalid_csosn: 'CSOSN inválido no produto ou na unidade.',
  invalid_icms_cst: 'CST do ICMS inválido no produto ou na unidade.',
  invalid_ibs_cbs_cst: 'CST do IBS/CBS inválido no produto ou na unidade.',
  nfce_not_configured: 'Envie o certificado da unidade antes de inutilizar.',
  invalid_range: 'Faixa de números inválida.',
  invalid_reason: 'Descreva o motivo com 15 a 255 caracteres.',
  number_not_reached: 'Esses números ainda não foram usados. Ajuste o próximo número em vez disso.',
  number_in_use: 'Há nota emitida nessa faixa; ela não pode ser inutilizada.',
  payment_method_missing: 'A comanda não tem forma de pagamento.',
  certificate_invalid: 'Não foi possível abrir o certificado. Confira o arquivo .pfx e a senha.',
  certificate_missing: 'Envie o certificado digital A1 da unidade.',
  certificate_expired: 'O certificado digital está vencido.',
  certificate_cnpj_mismatch: 'O certificado não pertence ao CNPJ desta unidade.',
  fiscal_environment_mismatch:
    'A emissão de notas está temporariamente indisponível. Fale com o suporte.',
  'Invalid certificate password': 'Senha do certificado incorreta.',
  'Unreadable PKCS#12 certificate': 'Arquivo de certificado inválido. Envie o .pfx do A1.',
  document_not_found: 'Nota não encontrada.',
  document_not_authorized: 'Só uma nota autorizada pode ser cancelada.',
  pending_unresolved: 'A SEFAZ ainda não confirmou a nota anterior. Tente de novo em instantes.',
  sefaz_unavailable: 'A SEFAZ não respondeu. Tente de novo em instantes.',
  fiscal_environment_unknown:
    'A emissão de notas está temporariamente indisponível. Fale com o suporte.',
  service_unavailable: 'O emissor de notas está fora do ar. Tente de novo em instantes.',
  timeout: FISCAL_FUNCTION_TIMEOUT_MESSAGE,
  internal_error:
    'Erro inesperado no emissor de notas. Tente de novo; se continuar, fale com o suporte.',
}

export function nfceErrorMessage(error: string, sefazMessage?: string | null): string {
  if (error === 'rejected' || error === 'denied') {
    const prefix = error === 'denied' ? 'Uso denegado pela SEFAZ' : 'Nota rejeitada pela SEFAZ'
    return sefazMessage ? `${prefix}: ${sefazMessage}` : `${prefix}.`
  }
  return MESSAGES[error] ?? 'Não foi possível concluir. Tente de novo.'
}

export function skippedNumbersNotice(skipped: readonly number[] | undefined): string | null {
  if (!skipped || skipped.length === 0) return null
  const list = skipped.join(', ')
  return skipped.length === 1
    ? `O número ${list} já estava inutilizado ou usado na SEFAZ e foi pulado.`
    : `Os números ${list} já estavam inutilizados ou usados na SEFAZ e foram pulados.`
}

export const CANCEL_REASON_MIN = 15
export const CANCEL_REASON_MAX = 255

export function unitStateRegistrationError(
  input: Pick<NfceSettingsInput, 'stateRegistration' | 'cityIbgeCode'>,
  unitState: string,
): string | null {
  const state = unitState.trim().toUpperCase()
  if (!STATE_REGISTRATION_STATES.includes(state)) {
    return 'Preencha a UF no endereço da unidade antes de configurar a nota fiscal'
  }
  if (stateOfIbgeCity(input.cityIbgeCode) !== state) {
    return `O município informado não é da UF da unidade (${state}): confira o endereço da unidade`
  }
  if (!isValidStateRegistrationFor(state, input.stateRegistration)) {
    return `Inscrição Estadual inválida para a UF da unidade (${state}): confira os dígitos`
  }
  return null
}
