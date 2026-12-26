import { NFE_CONTINGENCIES, type NfeContingency } from '@/domain'
import { FISCAL_FUNCTION_TIMEOUT_MESSAGE } from '@/features/fiscal/core/fiscal-function'

export type NfeSettingsInput = {
  unitId: string
  enabled: boolean
  series: number
  nextNumber: number
}

export type NfeContingencyInput = {
  unitId: string
  type: NfeContingency | null
  reason: string | null
}

export type NfeIssueInput = {
  orderId: string
  customerId: string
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

function isContingency(value: string): value is NfeContingency {
  return (NFE_CONTINGENCIES as readonly string[]).includes(value)
}

function between(value: string, min: number, max: number): boolean {
  return value.length >= min && value.length <= max
}

export function parseNfeSettingsForm(formData: FormData): NfeSettingsInput | string {
  const unitId = field(formData, 'unitId')
  if (!unitId) return 'Unidade não informada'
  const series = Number(field(formData, 'series'))
  if (!Number.isInteger(series) || series < 0 || series > 889) return 'Série inválida (0 a 889)'
  const nextNumber = Number(field(formData, 'nextNumber'))
  if (!Number.isInteger(nextNumber) || nextNumber < 1 || nextNumber > 999_999_999) {
    return 'Próximo número inválido'
  }
  return { unitId, enabled: formData.get('enabled') === 'on', series, nextNumber }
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

export function parseNfeIssueForm(formData: FormData): NfeIssueInput | string {
  const orderId = field(formData, 'orderId')
  if (!orderId) return 'Comanda não informada'
  const customerId = field(formData, 'customerId')
  if (!customerId) return 'Escolha o cliente da nota'
  return { orderId, customerId }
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
  recipient_not_found: 'Cliente não encontrado.',
  recipient_incomplete: 'Faltam dados do cliente para a NF-e. Complete o cadastro dele.',
  no_products: 'A NF-e lista produtos; esta comanda não tem nenhum.',
  product_without_ncm: 'Há produto sem NCM. Complete o cadastro do produto.',
  normal_regime_required:
    'Informe se a empresa é do Lucro Presumido ou do Lucro Real em Configurações → Notas fiscais.',
  st_item_without_cest:
    'Há produto com substituição tributária (ICMS-ST) sem CEST. Preencha o CEST no cadastro do produto.',
  already_issued: 'Esta comanda já tem NF-e emitida.',
  document_not_found: 'Nota não encontrada.',
  document_not_authorized: 'Só uma NF-e autorizada aceita esse pedido.',
  invalid_return_items: 'Escolha produtos desta nota para devolver.',
  return_exceeds_sold: 'A devolução passa da quantidade vendida menos o que já foi devolvido.',
  nothing_to_return: 'Todos os produtos desta nota já foram devolvidos.',
  difal_unverified:
    'Venda para consumidor final de outro estado ainda não está disponível: estamos validando as alíquotas de DIFAL com a legislação de cada estado.',
  tax_regime_not_supported: 'Informe o regime tributário no cadastro fiscal da unidade.',
  invalid_state_registration: 'Inscrição Estadual da unidade inválida.',
  invalid_csosn: 'Não foi possível calcular a tributação de um produto. Fale com o suporte.',
  invalid_icms_cst: 'Não foi possível calcular a tributação de um produto. Fale com o suporte.',
  item_without_taxation:
    'Não foi possível calcular a tributação de um produto. Fale com o suporte.',
  invalid_ibs_cbs_cst: 'CST do IBS/CBS inválido no produto ou na unidade.',
  invalid_reason: 'Descreva o motivo com 15 a 255 caracteres.',
  invalid_correction: 'Escreva a correção com 15 a 1000 caracteres.',
  too_many_corrections: 'Esta NF-e já tem 20 cartas de correção, o máximo permitido.',
  contingency_active: 'Desligue a contingência antes de inutilizar: o SVC não inutiliza números.',
  invalid_range: 'Faixa de números inválida.',
  number_not_reached: 'Esses números ainda não foram usados. Ajuste o próximo número em vez disso.',
  number_in_use: 'Há nota emitida nessa faixa; ela não pode ser inutilizada.',
  sefaz_unavailable: 'A SEFAZ não respondeu. Tente de novo ou ative a contingência SVC.',
  fiscal_environment_unknown:
    'A emissão de notas está temporariamente indisponível. Fale com o suporte.',
  service_unavailable: 'O emissor de notas está fora do ar. Tente de novo em instantes.',
  timeout: FISCAL_FUNCTION_TIMEOUT_MESSAGE,
  contingency_unavailable:
    'O SVC (contingência) também não respondeu. A NF-e segue pendente com o mesmo número: tente de novo em instantes.',
  internal_error:
    'Erro inesperado no emissor de notas. Tente de novo; se continuar, fale com o suporte.',
}

export function nfeErrorMessage(error: string, sefazMessage?: string | null): string {
  if (error === 'rejected' || error === 'denied') {
    const prefix = error === 'denied' ? 'Uso denegado pela SEFAZ' : 'NF-e rejeitada pela SEFAZ'
    return sefazMessage ? `${prefix}: ${sefazMessage}` : `${prefix}.`
  }
  const [code, state] = error.split(':')
  if (code === 'difal_unverified' && state) return difalUnverifiedMessage(state)
  return MESSAGES[error] ?? sefazMessage ?? 'Não foi possível concluir. Tente de novo.'
}

export function difalUnverifiedMessage(state: string): string {
  return `Venda para consumidor final de ${state} ainda não está liberada: a alíquota de DIFAL de ${state} ainda não foi conferida na legislação do estado. Emita para consumidor de outro estado ou aguarde a liberação.`
}
