import { z } from 'zod'
import { Attribution } from './attribution'

export const Customer = z.object({
  id: z.string(),
  orgId: z.string(),
  userId: z.string(),
  name: z.string(),
  mobile: z.string(),
  birthDate: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  hasAccount: z.boolean(),
  archivedAt: z.string().nullable(),
  deactivatedAt: z.string().nullable(),
  acquisition: Attribution.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Customer = z.infer<typeof Customer>

export const StoredCustomer = Customer.omit({
  name: true,
  mobile: true,
  birthDate: true,
  avatarUrl: true,
  hasAccount: true,
})
export type StoredCustomer = z.infer<typeof StoredCustomer>

export const BirthDateParseResult = z.union([
  z.object({ ok: z.literal(true), value: z.string().nullable() }),
  z.object({ ok: z.literal(false), error: z.string() }),
])
export type BirthDateParseResult = z.infer<typeof BirthDateParseResult>

export function parseBirthDate(raw: string, today: Date = new Date()): BirthDateParseResult {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { ok: true, value: null }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { ok: false, error: 'Data de nascimento inválida' }
  }
  const [year, month, day] = trimmed.split('-').map((s) => Number(s))
  if (year === undefined || month === undefined || day === undefined) {
    return { ok: false, error: 'Data de nascimento inválida' }
  }
  if (year < 1900) return { ok: false, error: 'Ano de nascimento muito antigo' }
  const candidate = new Date(year, month - 1, day)
  if (
    Number.isNaN(candidate.getTime()) ||
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return { ok: false, error: 'Data de nascimento inválida' }
  }
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  if (trimmed > todayIso) {
    return { ok: false, error: 'Data de nascimento não pode ser no futuro' }
  }
  return { ok: true, value: trimmed }
}

export function formatBirthDate(birthDate: string | null): string {
  if (!birthDate) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate)
  if (!match) return '—'
  const [, year, month, day] = match
  return `${day}/${month}/${year}`
}
