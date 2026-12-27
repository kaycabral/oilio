export type HoursRange = { readonly open: string; readonly close: string }
export type DayHours = HoursRange | readonly HoursRange[] | null

export const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const
export type Weekday = (typeof WEEKDAYS)[number]

export type Agenda = {
  readonly mode?: string
  readonly businessHours?: Partial<Record<Weekday, DayHours>> | null
}

export type Closure = { readonly startAt: string; readonly endAt: string }

export type GoogleDate = { year: number; month: number; day: number }
export type GoogleTime = { hours: number; minutes: number }
export type GoogleDay =
  'SUNDAY' | 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY'

export type RegularPeriod = {
  openDay: GoogleDay
  openTime: GoogleTime
  closeDay: GoogleDay
  closeTime: GoogleTime
}

export type SpecialPeriod =
  | { startDate: GoogleDate; endDate: GoogleDate; closed: true }
  | { startDate: GoogleDate; openTime: GoogleTime; endDate: GoogleDate; closeTime: GoogleTime }

export type ProfileSource = {
  readonly agenda: Agenda
  readonly timezone: string
  readonly closures: readonly Closure[]
  readonly mobile: string | null
  readonly websiteUri: string | null
  readonly description: string | null
}

export type LocationPatch = {
  readonly updateMask: string
  readonly body: {
    regularHours: { periods: RegularPeriod[] }
    specialHours: { specialHourPeriods: SpecialPeriod[] }
    phoneNumbers?: { primaryPhone: string }
    websiteUri: string
    profile: { description: string }
  }
}

type Interval = readonly [number, number]

const DAY_MINUTES = 24 * 60
export const SPECIAL_HOURS_HORIZON_DAYS = 365

function toMinutes(hhmm: string): number | null {
  const match = /^([01][0-9]|2[0-4]):([0-5][0-9])$/.exec(hhmm)
  if (!match) return null
  const minutes = Number(match[1]) * 60 + Number(match[2])
  return minutes > DAY_MINUTES ? null : minutes
}

function toTime(minutes: number): GoogleTime {
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 }
}

function googleDay(weekday: Weekday): GoogleDay {
  return weekday.toUpperCase() as GoogleDay
}

function rangesOf(value: DayHours | undefined): readonly HoursRange[] {
  if (!value) return []
  return Array.isArray(value) ? value : [value as HoursRange]
}

/** @remarks The unit's open intervals on a weekday, in minutes from local midnight; an overnight range is cut at midnight. */
export function dayIntervals(agenda: Agenda, weekday: Weekday): Interval[] {
  if (agenda.mode === 'always_open') return [[0, DAY_MINUTES]]
  const intervals: Interval[] = []
  for (const range of rangesOf(agenda.businessHours?.[weekday])) {
    const open = toMinutes(range.open)
    const close = toMinutes(range.close)
    if (open === null || close === null || open === close) continue
    intervals.push([open, close > open ? close : DAY_MINUTES])
  }
  return intervals.sort((a, b) => a[0] - b[0])
}

/** @remarks Weekly hours in the Business Information API shape: one period per open range. */
export function regularHours(agenda: Agenda): RegularPeriod[] {
  const periods: RegularPeriod[] = []
  for (const weekday of WEEKDAYS) {
    for (const [open, close] of dayIntervals(agenda, weekday)) {
      periods.push({
        openDay: googleDay(weekday),
        openTime: toTime(open),
        closeDay: googleDay(weekday),
        closeTime: toTime(close),
      })
    }
  }
  return periods
}

const FORMATTERS = new Map<string, Intl.DateTimeFormat>()

function formatter(timezone: string): Intl.DateTimeFormat {
  let dtf = FORMATTERS.get(timezone)
  if (!dtf) {
    dtf = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    FORMATTERS.set(timezone, dtf)
  }
  return dtf
}

type LocalInstant = { readonly date: string; readonly minutes: number }

/** @remarks A UTC instant as the unit's wall clock: storage is UTC, Google reads local dates and times. */
export function toLocal(utcIso: string, timezone: string): LocalInstant | null {
  const instant = new Date(utcIso)
  if (Number.isNaN(instant.getTime())) return null
  const parts = formatter(timezone).formatToParts(instant)
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  }
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number)
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
}

function googleDate(date: string): GoogleDate {
  const [year, month, day] = date.split('-').map(Number)
  return { year, month, day }
}

function subtract(open: readonly Interval[], blocked: readonly Interval[]): Interval[] {
  let remaining: Interval[] = [...open]
  for (const [bStart, bEnd] of blocked) {
    remaining = remaining.flatMap(([start, end]): Interval[] => {
      if (bEnd <= start || bStart >= end) return [[start, end]]
      const pieces: Interval[] = []
      if (bStart > start) pieces.push([start, bStart])
      if (bEnd < end) pieces.push([bEnd, end])
      return pieces
    })
  }
  return remaining
}

/**
 * @remarks Unit closures (one-off agenda blocks without a professional) as
 * Google special hours: a date fully blocked is closed; a partly blocked date
 * keeps the regular hours left over. Only from today (unit's clock) up to the
 * horizon; dates the closures do not touch stay on the weekly hours.
 */
export function specialHours(
  agenda: Agenda,
  closures: readonly Closure[],
  timezone: string,
  now: Date,
): SpecialPeriod[] {
  const today = toLocal(now.toISOString(), timezone)
  if (!today) return []
  const last = addDays(today.date, SPECIAL_HOURS_HORIZON_DAYS)
  const blockedByDate = new Map<string, Interval[]>()
  for (const closure of closures) {
    const start = toLocal(closure.startAt, timezone)
    const end = toLocal(closure.endAt, timezone)
    if (!start || !end || end.date < start.date) continue
    if (end.date === start.date && end.minutes <= start.minutes) continue
    for (let date = start.date; date <= end.date && date <= last; date = addDays(date, 1)) {
      const from = date === start.date ? start.minutes : 0
      const to = date === end.date ? end.minutes : DAY_MINUTES
      if (date < today.date || to <= from) continue
      blockedByDate.set(date, [...(blockedByDate.get(date) ?? []), [from, to]])
    }
  }
  const periods: SpecialPeriod[] = []
  for (const date of [...blockedByDate.keys()].sort()) {
    const open = dayIntervals(agenda, weekdayOf(date))
    const left = subtract(open, blockedByDate.get(date) ?? [])
    if (
      left.length === open.length &&
      left.every((r, i) => r[0] === open[i][0] && r[1] === open[i][1])
    ) {
      continue
    }
    const day = googleDate(date)
    if (left.length === 0) {
      periods.push({ startDate: day, endDate: day, closed: true })
      continue
    }
    for (const [from, to] of left) {
      periods.push({ startDate: day, openTime: toTime(from), endDate: day, closeTime: toTime(to) })
    }
  }
  return periods
}

/** @remarks The unit's WhatsApp (stored as 55 + DDD + number) in E.164. */
export function primaryPhone(mobile: string | null): string | null {
  return mobile && /^55[0-9]{10,11}$/.test(mobile) ? `+${mobile}` : null
}

/** @remarks The public booking page published as the "Agendar" action link. */
export function bookingUri(siteUrl: string, orgSlug: string, unitSlug: string): string {
  const base = siteUrl.endsWith('/') ? siteUrl.slice(0, -1) : siteUrl
  return `${base}/${encodeURIComponent(orgSlug)}/${encodeURIComponent(unitSlug)}`
}

/**
 * @remarks Everything Oilio owns on the Google profile, as one
 * `locations.patch`. The phone is only sent when the unit has one: Google
 * keeps a primary phone it cannot drop.
 */
export function buildLocationPatch(source: ProfileSource, now: Date): LocationPatch {
  const phone = primaryPhone(source.mobile)
  const mask = ['regularHours', 'specialHours', 'websiteUri', 'profile.description']
  if (phone) mask.push('phoneNumbers.primaryPhone')
  return {
    updateMask: mask.join(','),
    body: {
      regularHours: { periods: regularHours(source.agenda) },
      specialHours: {
        specialHourPeriods: specialHours(source.agenda, source.closures, source.timezone, now),
      },
      ...(phone ? { phoneNumbers: { primaryPhone: phone } } : {}),
      websiteUri: source.websiteUri ?? '',
      profile: { description: source.description ?? '' },
    },
  }
}
