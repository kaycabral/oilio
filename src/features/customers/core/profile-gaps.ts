import { Address, isAddressComplete, TaxIdentity } from '@/domain'

export const PROFILE_GAPS = ['taxId', 'mobile', 'address', 'email', 'birthDate'] as const
export type ProfileGap = (typeof PROFILE_GAPS)[number]

export const PROFILE_GAP_LABELS: Record<ProfileGap, string> = {
  taxId: 'Sem CPF/CNPJ',
  mobile: 'Sem WhatsApp',
  address: 'Sem endereço',
  email: 'Sem e-mail',
  birthDate: 'Sem data de nascimento',
}

export type ProfileData = {
  mobile: string | null
  birthDate: string | null
  email: string | null
  taxIdentity: unknown
  address: unknown
  anonymized: boolean
}

function isBlank(value: string | null): boolean {
  return value === null || value.trim() === ''
}

function hasTaxId(raw: unknown): boolean {
  const parsed = TaxIdentity.safeParse(raw)
  return parsed.success && parsed.data.taxId.trim() !== ''
}

function hasAddress(raw: unknown): boolean {
  const parsed = Address.safeParse(raw)
  return parsed.success && isAddressComplete(parsed.data)
}

/** @remarks Anonymized people have no gaps: their data was erased on purpose, not left incomplete. */
export function profileGaps(data: ProfileData): ProfileGap[] {
  if (data.anonymized) return []
  const missing: Record<ProfileGap, boolean> = {
    taxId: !hasTaxId(data.taxIdentity),
    mobile: isBlank(data.mobile),
    address: !hasAddress(data.address),
    email: isBlank(data.email),
    birthDate: isBlank(data.birthDate),
  }
  return PROFILE_GAPS.filter((gap) => missing[gap])
}

export function parseProfileGaps(raw: string | undefined): ProfileGap[] {
  const picked = new Set((raw ?? '').split(',').map((v) => v.trim()))
  return PROFILE_GAPS.filter((gap) => picked.has(gap))
}

export function serializeProfileGaps(gaps: readonly string[]): string | null {
  const valid = PROFILE_GAPS.filter((gap) => gaps.includes(gap))
  return valid.length > 0 ? valid.join(',') : null
}

/** @remarks Combined gaps widen the list: a row stays when it misses any of the picked fields. */
export function filterByProfileGaps<T>(
  items: readonly T[],
  gapsOf: (item: T) => readonly ProfileGap[],
  picked: readonly ProfileGap[],
): T[] {
  if (picked.length === 0) return [...items]
  return items.filter((item) => gapsOf(item).some((gap) => picked.includes(gap)))
}

export function countProfileGaps<T>(
  items: readonly T[],
  gapsOf: (item: T) => readonly ProfileGap[],
): Record<ProfileGap, number> {
  const counts: Record<ProfileGap, number> = {
    taxId: 0,
    mobile: 0,
    address: 0,
    email: 0,
    birthDate: 0,
  }
  for (const item of items) for (const gap of gapsOf(item)) counts[gap] += 1
  return counts
}
