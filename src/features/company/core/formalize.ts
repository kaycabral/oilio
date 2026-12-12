import {
  Address,
  type CompanyProfile,
  CompanyProfile as CompanyProfileSchema,
  isActiveRegistrationStatus,
  normalizeTaxId,
} from '@/domain'
import { formString } from '@/shared/form-data'
import { isValidCnpj } from '@cbrl/br/tax-id'

export type FormalizationInput = {
  taxId: string
  companyProfile: CompanyProfile
  legalName: string
  tradeName: string | null
  address: Address | null
}

const decodeCompanyProfile = (value: unknown) => CompanyProfileSchema.safeParse(value)

function addressFromForm(formData: FormData): Address | null | string {
  if (formData.get('useReceitaAddress') !== 'on') return null
  try {
    const decoded = Address.safeParse(JSON.parse(formString(formData, 'address')))
    return decoded.success ? decoded.data : 'Endereço da Receita inválido. Consulte novamente.'
  } catch {
    return 'Endereço da Receita inválido. Consulte novamente.'
  }
}

export function sameStateAndCity(a: Address, b: Address): boolean {
  const normalize = (value: string) =>
    value.normalize('NFD').replace(/\p{M}/gu, '').trim().toUpperCase()
  return normalize(a.state) === normalize(b.state) && normalize(a.city) === normalize(b.city)
}

export function parseFormalizationFromForm(formData: FormData): FormalizationInput | string {
  const taxId = normalizeTaxId(formString(formData, 'taxId').trim())
  if (!isValidCnpj(taxId)) return 'CNPJ inválido'

  const profileRaw = formString(formData, 'profile').trim()
  if (profileRaw.length === 0) return 'Consulte o CNPJ antes de confirmar'

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(profileRaw)
  } catch {
    return 'Dados do CNPJ inválidos. Consulte novamente.'
  }

  const decoded = decodeCompanyProfile(parsedJson)
  if (!decoded.success) return 'Dados do CNPJ inválidos. Consulte novamente.'
  const companyProfile = decoded.data

  if (normalizeTaxId(companyProfile.taxId) !== taxId) {
    return 'Dados do CNPJ inválidos. Consulte novamente.'
  }

  if (!isActiveRegistrationStatus(companyProfile.registrationStatus)) {
    return 'Só é possível formalizar um CNPJ com situação cadastral ATIVA na Receita.'
  }

  const legalName = formString(formData, 'legalName').trim()
  if (legalName.length < 2) return 'Razão social não informada pela consulta. Tente novamente.'
  const tradeNameRaw = formString(formData, 'tradeName').trim()
  const address = addressFromForm(formData)
  if (typeof address === 'string') return address

  return {
    taxId,
    companyProfile: { ...companyProfile, taxId },
    legalName,
    tradeName: tradeNameRaw.length > 0 ? tradeNameRaw : null,
    address,
  }
}
