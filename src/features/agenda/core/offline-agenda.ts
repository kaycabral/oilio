import {
  AppointmentStatus,
  getTodayInOrgTz,
  shiftDateInOrgTz,
  toOrgTime,
  type Appointment,
} from '@/domain'
import { z } from 'zod'

export const OFFLINE_AGENDA_DAYS = 3
export const OFFLINE_AGENDA_TTL_MS = 3 * 24 * 60 * 60 * 1000

const OfflineAgendaEntry = z.object({
  startAt: z.string(),
  endAt: z.string(),
  customer: z.string(),
  service: z.string(),
  professional: z.string(),
  status: AppointmentStatus,
})
export type OfflineAgendaEntry = z.infer<typeof OfflineAgendaEntry>

const OfflineAgendaDay = z.object({
  date: z.string(),
  entries: z.array(OfflineAgendaEntry),
})
export type OfflineAgendaDay = z.infer<typeof OfflineAgendaDay>

const OfflineAgenda = z.object({
  version: z.literal(1),
  orgId: z.string(),
  unitId: z.string(),
  unitName: z.string(),
  timezone: z.string(),
  savedAt: z.string(),
  days: z.array(OfflineAgendaDay),
})
export type OfflineAgenda = z.infer<typeof OfflineAgenda>

export function firstName(name: string | undefined): string {
  const first = name?.trim().split(/\s+/)[0]
  return first && first.length > 0 ? first : 'Cliente'
}

export function offlineAgendaDates(today: string, timezone: string): string[] {
  return Array.from({ length: OFFLINE_AGENDA_DAYS }, (_, i) => shiftDateInOrgTz(today, i, timezone))
}

export function buildOfflineAgenda(input: {
  orgId: string
  unitId: string
  unitName: string
  timezone: string
  now: Date
  appointments: readonly Appointment[]
  customerNames: Readonly<Record<string, string>>
  serviceNames: Readonly<Record<string, string>>
  professionalNames: Readonly<Record<string, string>>
}): OfflineAgenda {
  const { timezone } = input
  const dates = offlineAgendaDates(getTodayInOrgTz(timezone, input.now), timezone)
  const visible = input.appointments
    .filter((a) => a.status !== 'cancelled')
    .slice()
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
  return {
    version: 1,
    orgId: input.orgId,
    unitId: input.unitId,
    unitName: input.unitName,
    timezone,
    savedAt: input.now.toISOString(),
    days: dates.map((date) => ({
      date,
      entries: visible
        .filter((a) => toOrgTime(a.startAt, timezone).dateISO === date)
        .map((a) => ({
          startAt: a.startAt,
          endAt: a.endAt,
          customer: firstName(input.customerNames[a.customerId]),
          service: input.serviceNames[a.serviceId] ?? 'Serviço',
          professional: input.professionalNames[a.memberOperationId] ?? 'Profissional',
          status: a.status,
        })),
    })),
  }
}

export function serializeOfflineAgenda(agenda: OfflineAgenda): string {
  return JSON.stringify(agenda)
}

export function parseOfflineAgenda(raw: string | null, now: Date): OfflineAgenda | null {
  if (raw === null) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  const parsed = OfflineAgenda.safeParse(value)
  if (!parsed.success) return null
  const savedAt = new Date(parsed.data.savedAt).getTime()
  if (Number.isNaN(savedAt)) return null
  if (now.getTime() - savedAt > OFFLINE_AGENDA_TTL_MS) return null
  return parsed.data
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function orgClock(utcIso: string, timezone: string): string {
  const { hour, minute } = toOrgTime(utcIso, timezone)
  return `${pad(hour)}:${pad(minute)}`
}

export function offlineBannerText(agenda: OfflineAgenda): string {
  return `Sem internet: mostrando a agenda salva às ${orgClock(agenda.savedAt, agenda.timezone)}`
}

export function offlineDayTitle(date: string, today: string): string {
  const label = new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    timeZone: 'UTC',
  })
  if (date === today) return `Hoje, ${label}`
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function upcomingDays(agenda: OfflineAgenda, now: Date): OfflineAgendaDay[] {
  const today = getTodayInOrgTz(agenda.timezone, now)
  return agenda.days.filter((day) => day.date >= today)
}

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  scheduled: 'Agendado',
  in_service: 'Em atendimento',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  no_show: 'Não compareceu',
}

export function offlineStatusLabel(status: AppointmentStatus): string {
  return STATUS_LABEL[status]
}
