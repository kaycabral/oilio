/** @remarks Masks free typing into `DD/MM/AA`. */
export function maskBirthDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 6)
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 6)].filter(Boolean).join('/')
}

/**
 * Converts `DD/MM/AA` to ISO `YYYY-MM-DD`, or `null` when incomplete or invalid.
 * @remarks A two-digit year is the most recent one not after `today` (birth dates are past).
 */
export function birthDateToIso(text: string, today: Date = new Date()): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(text)
  if (!m) return null
  const [, dd, mm, yy] = m
  const day = Number(dd)
  const month = Number(mm)
  const currentYear = today.getFullYear()
  const century = Math.floor(currentYear / 100) * 100
  let year = century + Number(yy)
  if (year > currentYear) year -= 100
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  if (date > today) return null
  return `${String(year)}-${mm}-${dd}`
}

/** @remarks Formats ISO `YYYY-MM-DD` as `DD/MM/AA` for the input. */
export function isoToBirthDate(iso: string | null | undefined): string {
  const m = /^\d{2}(\d{2})-(\d{2})-(\d{2})$/.exec(iso ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}
