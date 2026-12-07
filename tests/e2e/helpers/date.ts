export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun'

const WEEKDAY_INDEX: Record<Weekday, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

/** @remarks The zone every seeded unit runs in; "today" for a spec is today there, not on the UTC CI runner (they differ after 21h in Brasília). */
export const ORG_TIMEZONE = 'America/Sao_Paulo'

/** @remarks Today's date (YYYY-MM-DD) in the units' zone. */
export function todayInOrg(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ORG_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** @remarks Calendar arithmetic on a YYYY-MM-DD date, independent of any zone. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return toIsoDate(d)
}

function weekdayOf(isoDate: string): number {
  return new Date(`${isoDate}T12:00:00Z`).getUTCDay()
}

/** @remarks The next given weekday strictly after today in the units' zone. */
export function nextWeekday(target: Weekday | number): string {
  const targetIdx = typeof target === 'number' ? target : WEEKDAY_INDEX[target]
  const today = todayInOrg()
  for (let i = 1; i <= 7; i++) {
    const candidate = addDays(today, i)
    if (weekdayOf(candidate) === targetIdx) return candidate
  }
  throw new Error(`weekday not found within a week: ${String(target)}`)
}

/** @remarks The next Monday-to-Friday strictly after today (or from today with `includeToday`) in the units' zone. */
export function nextBusinessDay({ includeToday = false } = {}): string {
  let candidate = includeToday ? todayInOrg() : addDays(todayInOrg(), 1)
  while (weekdayOf(candidate) === 0 || weekdayOf(candidate) === 6) candidate = addDays(candidate, 1)
  return candidate
}

export function toIsoDate(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
