import {
  IE_INDICATORS,
  NfceRegistryCheck,
  type Address,
  type IeIndicator,
  type TaxIdentity,
} from '@/domain'
import { isValidStateRegistrationFor } from '@/domain/utils/state-registration'
import { normalizePostalCode } from '@cbrl/br/postal-code'
import { formatCnpj, formatCpf, isValidCnpj, isValidCpf } from '@cbrl/br/tax-id'

export type CustomerProfile = {
  email: string | null
  taxId: string | null
  legalName: string | null
  ieIndicator: IeIndicator
  stateRegistration: string | null
  address: Address | null
}

export type CustomerProfileInput = {
  email: string
  taxId: string
  legalName: string
  ieIndicator: string
  stateRegistration: string
  address: Address
}

export const EMPTY_CUSTOMER_PROFILE: CustomerProfile = {
  email: null,
  taxId: null,
  legalName: null,
  ieIndicator: 9,
  stateRegistration: null,
  address: null,
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function emptyAddress(address: Address): boolean {
  return (
    !address.postalCode.trim() &&
    !address.street.trim() &&
    !address.city.trim() &&
    !address.neighborhood.trim() &&
    !(address.number ?? '').trim()
  )
}

function orNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim()
  return trimmed.length === 0 ? null : trimmed
}

function cleanAddress(address: Address): Address | { error: string } | null {
  if (emptyAddress(address)) return null
  const rawCep = address.postalCode.trim()
  const postalCode = rawCep ? normalizePostalCode(rawCep) : ''
  if (postalCode === null) return { error: 'CEP inválido' }
  const ibge = (address.cityIbgeCode ?? '').replace(/\D/g, '')
  return {
    postalCode,
    state: address.state.trim().toUpperCase().slice(0, 2),
    city: address.city.trim(),
    neighborhood: address.neighborhood.trim(),
    street: address.street.trim(),
    number: orNull(address.number),
    complement: orNull(address.complement),
    cityIbgeCode: ibge.length === 7 ? ibge : null,
  }
}

export function isCnpjTaxId(taxId: string | null): boolean {
  return taxId !== null && taxId.length === 14
}

function parseTaxId(raw: string): string | null | { error: string } {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 0) return null
  if (digits.length === 11 && isValidCpf(digits)) return digits
  if (digits.length === 14 && isValidCnpj(digits)) return digits
  return { error: 'CPF ou CNPJ inválido' }
}

function parseIeIndicator(raw: string): IeIndicator | null {
  if (raw.trim() === '') return 9
  return IE_INDICATORS.find((indicator) => String(indicator) === raw.trim()) ?? null
}

function parseLegalName(taxId: string | null, raw: string): string | null | { error: string } {
  if (!isCnpjTaxId(taxId)) return null
  const legalName = orNull(raw.replace(/\s+/g, ' '))
  if (legalName === null || legalName.length < 2) {
    return { error: 'Informe a razão social da empresa' }
  }
  if (legalName.length > 120) return { error: 'Razão social muito longa' }
  return legalName
}

function parseStateRegistration(
  ieIndicator: IeIndicator,
  raw: string,
  address: Address | null,
): string | null | { error: string } {
  if (ieIndicator !== 1) return null
  const registration = raw.toUpperCase().replace(/[^0-9P]/g, '')
  if (registration.length === 0) return { error: 'Informe a Inscrição Estadual' }
  if (!address?.state) {
    return { error: 'Informe o endereço para conferir a Inscrição Estadual' }
  }
  if (!isValidStateRegistrationFor(address.state, registration)) {
    return { error: `Inscrição Estadual inválida para ${address.state}` }
  }
  return registration
}

function isError(value: unknown): value is { error: string } {
  return typeof value === 'object' && value !== null && 'error' in value
}

export function parseCustomerProfile(
  input: CustomerProfileInput,
): { ok: true; profile: CustomerProfile } | { ok: false; error: string } {
  const email = input.email.trim().toLowerCase()
  if (email && !EMAIL_PATTERN.test(email)) return { ok: false, error: 'E-mail inválido' }
  const taxId = parseTaxId(input.taxId)
  if (isError(taxId)) return { ok: false, ...taxId }
  const legalName = parseLegalName(taxId, input.legalName)
  if (isError(legalName)) return { ok: false, ...legalName }
  const ieIndicator = parseIeIndicator(input.ieIndicator)
  if (ieIndicator === null) return { ok: false, error: 'Situação no ICMS inválida' }
  const address = cleanAddress(input.address)
  if (isError(address)) return { ok: false, ...address }
  const stateRegistration = parseStateRegistration(ieIndicator, input.stateRegistration, address)
  if (isError(stateRegistration)) return { ok: false, ...stateRegistration }
  return {
    ok: true,
    profile: { email: email || null, taxId, legalName, ieIndicator, stateRegistration, address },
  }
}

export function formatCustomerTaxId(taxId: string | null): string | null {
  if (!taxId) return null
  return taxId.length === 14 ? formatCnpj(taxId) : formatCpf(taxId)
}

function addressMissing(address: Address | null): string[] {
  if (!address) return ['Endereço']
  const missing: string[] = []
  if (address.postalCode.replace(/\D/g, '').length !== 8) missing.push('CEP')
  if (!address.street.trim()) missing.push('Rua')
  if (!address.neighborhood.trim()) missing.push('Bairro')
  if (!address.city.trim() || !/^[A-Z]{2}$/.test(address.state.trim().toUpperCase())) {
    missing.push('Cidade e UF')
  } else if (!address.cityIbgeCode) {
    missing.push('Cidade (confira o nome: não foi encontrada no IBGE)')
  }
  return missing
}

export function nfeMissingFields(name: string, profile: CustomerProfile): string[] {
  const company = isCnpjTaxId(profile.taxId)
  return [
    ...(profile.taxId ? [] : ['CPF ou CNPJ']),
    ...(company && !profile.legalName ? ['Razão social'] : []),
    ...(!company && name.trim().length < 2 ? ['Nome'] : []),
    ...addressMissing(profile.address),
    ...(profile.ieIndicator === 1 && !profile.stateRegistration ? ['Inscrição Estadual'] : []),
  ]
}

export function customerProfileFrom(stored: {
  email: string | null
  taxIdentity: TaxIdentity | null
  address: Address | null
}): CustomerProfile {
  const tax = stored.taxIdentity
  return {
    email: stored.email,
    taxId: tax?.taxId ?? null,
    legalName: tax?.kind === 'company' ? tax.legalName : null,
    ieIndicator: tax?.ieIndicator ?? 9,
    stateRegistration: tax?.stateRegistration ?? null,
    address: stored.address,
  }
}

export function readCustomerProfileForm(formData: FormData): CustomerProfileInput {
  const text = (key: string) => {
    const value = formData.get(key)
    return typeof value === 'string' ? value.trim() : ''
  }
  return {
    email: text('email'),
    taxId: text('taxId'),
    legalName: text('legalName'),
    ieIndicator: text('ieIndicator'),
    stateRegistration: text('stateRegistration'),
    address: {
      postalCode: text('postalCode'),
      state: text('state'),
      city: text('city'),
      neighborhood: text('neighborhood'),
      street: text('street'),
      number: text('number'),
      complement: text('complement'),
      cityIbgeCode: text('cityIbgeCode'),
    },
  }
}

export function hasProfileInput(input: CustomerProfileInput): boolean {
  return (
    input.email !== '' ||
    input.taxId !== '' ||
    Object.values(input.address).some((value) => (value ?? '') !== '')
  )
}

export function registryLookupTarget(
  profile: CustomerProfile,
): { cnpj: string; state: string } | null {
  const cnpj = profile.taxId?.replace(/\D/g, '') ?? ''
  const state = profile.address?.state.trim().toUpperCase() ?? ''
  if (cnpj.length !== 14 || !/^[A-Z]{2}$/.test(state)) return null
  if (profile.ieIndicator !== 9 || profile.stateRegistration) return null
  return { cnpj, state }
}

export function prefillFromRegistry(
  profile: CustomerProfile,
  lookup: unknown,
): CustomerProfile | null {
  if (!registryLookupTarget(profile)) return null
  const check = NfceRegistryCheck.safeParse(lookup)
  if (!check.success || check.data.status !== 'found' || !check.data.enabled) return null
  return {
    ...profile,
    ieIndicator: 1,
    stateRegistration: check.data.stateRegistration,
    legalName: profile.legalName ?? (check.data.name || null),
  }
}
