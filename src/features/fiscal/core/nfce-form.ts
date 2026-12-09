import {
  isValidStateRegistration,
  NFCE_CSOSN,
  NFCE_ENVIRONMENTS,
  type NfceCsosn,
  type NfceEnvironment,
} from '@/domain'

export type NfceSettingsInput = {
  unitId: string
  enabled: boolean
  environment: NfceEnvironment
  stateRegistration: string
  cityIbgeCode: string
  series: number
  nextNumber: number
  cscId: string
  cscSecret: string | null
  defaultCfop: string
  defaultCsosn: NfceCsosn
  defaultPisCofinsCst: string
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function digits(value: string): string {
  return value.replace(/\D/g, '')
}

function isEnvironment(value: string): value is NfceEnvironment {
  return (NFCE_ENVIRONMENTS as readonly string[]).includes(value)
}

function isCsosn(value: string): value is NfceCsosn {
  return (NFCE_CSOSN as readonly string[]).includes(value)
}

export function parseNfceSettingsForm(formData: FormData): NfceSettingsInput | string {
  const unitId = field(formData, 'unitId')
  if (!unitId) return 'Unidade não informada'

  const environment = field(formData, 'environment')
  if (!isEnvironment(environment)) return 'Ambiente inválido'

  const stateRegistration = digits(field(formData, 'stateRegistration'))
  if (stateRegistration.length < 2 || stateRegistration.length > 14) {
    return 'Informe a Inscrição Estadual'
  }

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

  const cscSecret = field(formData, 'cscSecret')
  return {
    unitId,
    enabled: formData.get('enabled') === 'on',
    environment,
    stateRegistration,
    cityIbgeCode,
    series,
    nextNumber,
    cscId: field(formData, 'cscId'),
    cscSecret: cscSecret.length > 0 ? cscSecret : null,
    defaultCfop,
    defaultCsosn,
    defaultPisCofinsCst,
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
  already_issued: 'Esta comanda já tem NFC-e autorizada.',
  unit_without_cnpj: 'A unidade não tem CNPJ.',
  tax_regime_not_supported:
    'Por enquanto a emissão atende Simples Nacional e MEI. Fale com o suporte.',
  payment_method_missing: 'A comanda não tem forma de pagamento.',
  certificate_invalid: 'Não foi possível abrir o certificado. Confira o arquivo .pfx e a senha.',
  certificate_missing: 'Envie o certificado digital A1 da unidade.',
  certificate_expired: 'O certificado digital está vencido.',
  certificate_cnpj_mismatch: 'O certificado não pertence ao CNPJ desta unidade.',
  'Invalid certificate password': 'Senha do certificado incorreta.',
  'Unreadable PKCS#12 certificate': 'Arquivo de certificado inválido. Envie o .pfx do A1.',
  document_not_found: 'Nota não encontrada.',
  document_not_authorized: 'Só uma nota autorizada pode ser cancelada.',
  pending_unresolved: 'A SEFAZ ainda não confirmou a nota anterior. Tente de novo em instantes.',
  sefaz_unavailable: 'A SEFAZ não respondeu. Tente de novo em instantes.',
  service_unavailable: 'O emissor de notas está fora do ar. Tente de novo em instantes.',
}

export function nfceErrorMessage(error: string, sefazMessage?: string | null): string {
  if (error === 'rejected' || error === 'denied') {
    const prefix = error === 'denied' ? 'Uso denegado pela SEFAZ' : 'Nota rejeitada pela SEFAZ'
    return sefazMessage ? `${prefix}: ${sefazMessage}` : `${prefix}.`
  }
  return MESSAGES[error] ?? 'Não foi possível concluir. Tente de novo.'
}

export const CANCEL_REASON_MIN = 15
export const CANCEL_REASON_MAX = 255
