import { buildAppointment } from '@/shared/fixtures/domain-builders'
import { describe, expect, it } from 'vitest'
import {
  buildOfflineAgenda,
  firstName,
  OFFLINE_AGENDA_TTL_MS,
  offlineBannerText,
  offlineDayTitle,
  offlineStatusLabel,
  orgClock,
  parseOfflineAgenda,
  serializeOfflineAgenda,
  upcomingDays,
} from './offline-agenda'

const TZ = 'America/Sao_Paulo'
const NOW = new Date('2026-12-17T13:05:00.000Z')

function agenda() {
  return buildOfflineAgenda({
    orgId: 'org-1',
    unitId: 'unit-1',
    unitName: 'Centro',
    timezone: TZ,
    now: NOW,
    appointments: [
      buildAppointment('b', 'org-1', NOW.toISOString(), {
        startAt: '2026-12-18T14:00:00.000Z',
        endAt: '2026-12-18T14:30:00.000Z',
        customerId: 'c2',
        serviceId: 's1',
        memberOperationId: 'p1',
      }),
      buildAppointment('a', 'org-1', NOW.toISOString(), {
        startAt: '2026-12-17T12:00:00.000Z',
        endAt: '2026-12-17T12:45:00.000Z',
        customerId: 'c1',
        serviceId: 's1',
        memberOperationId: 'p1',
        status: 'in_service',
      }),
      buildAppointment('x', 'org-1', NOW.toISOString(), {
        startAt: '2026-12-17T15:00:00.000Z',
        endAt: '2026-12-17T15:30:00.000Z',
        status: 'cancelled',
      }),
      buildAppointment('late', 'org-1', NOW.toISOString(), {
        startAt: '2026-12-18T02:30:00.000Z',
        endAt: '2026-12-18T03:00:00.000Z',
        customerId: 'gone',
        serviceId: 'gone',
        memberOperationId: 'gone',
      }),
    ],
    customerNames: { c1: 'Maria  da Silva', c2: 'João Souza' },
    serviceNames: { s1: 'Corte' },
    professionalNames: { p1: 'Zé' },
  })
}

describe('buildOfflineAgenda', () => {
  it('keeps only first name, service, time and professional for today and the next days', () => {
    const built = agenda()
    expect(built.days.map((d) => d.date)).toEqual(['2026-12-17', '2026-12-18', '2026-12-19'])
    expect(built.days[0]?.entries).toEqual([
      {
        startAt: '2026-12-17T12:00:00.000Z',
        endAt: '2026-12-17T12:45:00.000Z',
        customer: 'Maria',
        service: 'Corte',
        professional: 'Zé',
        status: 'in_service',
      },
      {
        startAt: '2026-12-18T02:30:00.000Z',
        endAt: '2026-12-18T03:00:00.000Z',
        customer: 'Cliente',
        service: 'Serviço',
        professional: 'Profissional',
        status: 'scheduled',
      },
    ])
    expect(built.days[1]?.entries.map((e) => e.customer)).toEqual(['João'])
    expect(built.days[2]?.entries).toEqual([])
    expect(JSON.stringify(built)).not.toContain('Silva')
  })
})

describe('parseOfflineAgenda', () => {
  it('round-trips a fresh snapshot', () => {
    const built = agenda()
    expect(parseOfflineAgenda(serializeOfflineAgenda(built), NOW)).toEqual(built)
  })

  it('drops missing, broken, foreign and expired snapshots', () => {
    expect(parseOfflineAgenda(null, NOW)).toBeNull()
    expect(parseOfflineAgenda('{', NOW)).toBeNull()
    expect(parseOfflineAgenda('{"version":2}', NOW)).toBeNull()
    expect(
      parseOfflineAgenda(serializeOfflineAgenda({ ...agenda(), savedAt: 'nope' }), NOW),
    ).toBeNull()
    const later = new Date(NOW.getTime() + OFFLINE_AGENDA_TTL_MS + 1)
    expect(parseOfflineAgenda(serializeOfflineAgenda(agenda()), later)).toBeNull()
  })
})

describe('display helpers', () => {
  it('shows times in the org timezone', () => {
    expect(orgClock('2026-12-17T12:00:00.000Z', TZ)).toBe('09:00')
    expect(offlineBannerText(agenda())).toBe('Sem internet: mostrando a agenda salva às 10:05')
  })

  it('titles days and hides the ones already gone', () => {
    expect(offlineDayTitle('2026-12-17', '2026-12-17')).toBe('Hoje, quinta-feira, 17 de dezembro')
    expect(offlineDayTitle('2026-12-18', '2026-12-17')).toBe('Sexta-feira, 18 de dezembro')
    const nextDay = new Date('2026-12-18T12:00:00.000Z')
    expect(upcomingDays(agenda(), nextDay).map((d) => d.date)).toEqual(['2026-12-18', '2026-12-19'])
  })

  it('names names and statuses', () => {
    expect(firstName(undefined)).toBe('Cliente')
    expect(firstName('   ')).toBe('Cliente')
    expect(firstName('Ana Paula')).toBe('Ana')
    expect(offlineStatusLabel('no_show')).toBe('Não compareceu')
  })
})
