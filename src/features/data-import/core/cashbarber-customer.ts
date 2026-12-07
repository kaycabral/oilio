import { type Address, parseBirthDate } from '@/domain'
import { normalizeBrazilMobile } from '@cbrl/br/phone'
import { normalizePostalCode } from '@cbrl/br/postal-code'
import { normalizeCpf } from '@cbrl/br/tax-id'
import { z } from 'zod'

export const CashBarberCustomer = z.object({
  id: z.number(),
  cli_name: z.string().nullable(),
  cli_cpf: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  cli_telefone: z.string().nullable().optional(),
  cli_data_nascimento: z.string().nullable().optional(),
  cli_cep: z.string().nullable().optional(),
  cli_logradouro: z.string().nullable().optional(),
  cli_numero: z.string().nullable().optional(),
  cli_complemento: z.string().nullable().optional(),
  cli_bairro: z.string().nullable().optional(),
  cli_cidade: z.string().nullable().optional(),
  cli_estado: z.string().nullable().optional(),
})
export type CashBarberCustomer = z.infer<typeof CashBarberCustomer>

export type ImportedCustomer = {
  externalId: string
  name: string
  mobile: string | null
  email: string | null
  birthDate: string | null
  taxId: string | null
  address: Address | null
}

export type CustomerSkipReason = 'no_name' | 'placeholder'

export type NormalizedCustomer =
  | { ok: true; customer: ImportedCustomer }
  | { ok: false; externalId: string; reason: CustomerSkipReason }

const PLACEHOLDER_NAMES = new Set(['cliente avulso', 'avulso', 'teste', 'teste suporte', 'cliente'])
const PLACEHOLDER_BIRTH_DATES = new Set(['2000-01-01', '1900-01-01'])
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function clean(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const trimmed = value.trim().replace(/\s+/g, ' ')
  return trimmed.length === 0 ? null : trimmed
}

function foldName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

function normalizeMobile(raw: string | null): string | null {
  if (!raw) return null
  const mobile = normalizeBrazilMobile(raw)
  if (!mobile) return null
  const local = mobile.slice(4)
  if (/^9(\d)\1{7}$/.test(local)) return null
  return mobile
}

function normalizeEmail(raw: string | null): string | null {
  if (!raw) return null
  const email = raw.toLowerCase()
  return EMAIL_PATTERN.test(email) ? email : null
}

function normalizeBirthDate(raw: string | null, today: Date): string | null {
  if (!raw) return null
  const day = raw.slice(0, 10)
  if (PLACEHOLDER_BIRTH_DATES.has(day)) return null
  const parsed = parseBirthDate(day, today)
  return parsed.ok ? parsed.value : null
}

function normalizeAddress(raw: CashBarberCustomer): Address | null {
  const street = clean(raw.cli_logradouro)
  const city = clean(raw.cli_cidade)
  const postalCode = raw.cli_cep ? normalizePostalCode(raw.cli_cep) : null
  if (!street && !city && !postalCode) return null
  return {
    postalCode: postalCode ?? '',
    state: clean(raw.cli_estado)?.toUpperCase().slice(0, 2) ?? '',
    city: city ?? '',
    neighborhood: clean(raw.cli_bairro) ?? '',
    street: street ?? '',
    number: clean(raw.cli_numero),
    complement: clean(raw.cli_complemento),
  }
}

export function normalizeCashBarberCustomer(
  raw: CashBarberCustomer,
  today: Date = new Date(),
): NormalizedCustomer {
  const externalId = String(raw.id)
  const name = clean(raw.cli_name)
  if (!name || name.length < 2) return { ok: false, externalId, reason: 'no_name' }
  if (PLACEHOLDER_NAMES.has(foldName(name))) return { ok: false, externalId, reason: 'placeholder' }
  return {
    ok: true,
    customer: {
      externalId,
      name: name.slice(0, 120),
      mobile: normalizeMobile(clean(raw.cli_telefone)),
      email: normalizeEmail(clean(raw.email)),
      birthDate: normalizeBirthDate(clean(raw.cli_data_nascimento), today),
      taxId: raw.cli_cpf ? normalizeCpf(raw.cli_cpf) : null,
      address: normalizeAddress(raw),
    },
  }
}
