import { type Address } from '@/domain'
import { formatPostalCode, normalizePostalCode } from '@cbrl/br/postal-code'
import { formatCpf, normalizeCpf } from '@cbrl/br/tax-id'

export type CustomerProfile = {
  email: string | null
  taxId: string | null
  address: Address | null
}

export type CustomerProfileInput = {
  email: string
  taxId: string
  address: Address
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

function cleanAddress(address: Address): Address | { error: string } | null {
  if (emptyAddress(address)) return null
  const rawCep = address.postalCode.trim()
  const postalCode = rawCep ? normalizePostalCode(rawCep) : ''
  if (postalCode === null) return { error: 'CEP inválido' }
  const trim = (v: string | null) => {
    const t = (v ?? '').trim()
    return t.length === 0 ? null : t
  }
  return {
    postalCode,
    state: address.state.trim().toUpperCase().slice(0, 2),
    city: address.city.trim(),
    neighborhood: address.neighborhood.trim(),
    street: address.street.trim(),
    number: trim(address.number),
    complement: trim(address.complement),
  }
}

export function parseCustomerProfile(
  input: CustomerProfileInput,
): { ok: true; profile: CustomerProfile } | { ok: false; error: string } {
  const email = input.email.trim().toLowerCase()
  if (email && !EMAIL_PATTERN.test(email)) return { ok: false, error: 'E-mail inválido' }
  const rawTax = input.taxId.trim()
  const taxId = rawTax ? normalizeCpf(rawTax) : null
  if (rawTax && !taxId) return { ok: false, error: 'CPF inválido' }
  const address = cleanAddress(input.address)
  if (address && 'error' in address) return { ok: false, error: address.error }
  return { ok: true, profile: { email: email || null, taxId, address } }
}

export function formatCustomerCpf(taxId: string | null): string | null {
  return taxId ? formatCpf(taxId) : null
}

export function formatAddressLines(address: Address | null): string[] {
  if (!address) return []
  const streetLine = [address.street, address.number].filter(Boolean).join(', ')
  const first = [streetLine, address.complement].filter(Boolean).join(' · ')
  const cityState = [address.city, address.state].filter(Boolean).join(' - ')
  const second = [address.neighborhood, cityState].filter(Boolean).join(', ')
  const cep = address.postalCode ? `CEP ${formatPostalCode(address.postalCode)}` : ''
  return [first, second, cep].filter((line) => line.length > 0)
}
