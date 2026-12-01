import { memoryTables } from '@/features/notifications/adapters/memory-tables'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const db: { current: unknown } = { current: null }
  return { db }
})

vi.mock('server-only', () => ({}))
vi.mock('@/shared/api-flags', () => ({ flagNotFound: () => null }))
vi.mock('@/shared/cron-auth', () => ({ isAuthorizedCron: () => true }))
vi.mock('@/shared/db/service', () => ({ serviceDb: () => mocks.db.current }))

import { GET } from './route'

const WEEKDAY_HOURS = {
  monday: { open: '08:00', close: '18:00' },
  tuesday: { open: '08:00', close: '18:00' },
  wednesday: { open: '08:00', close: '18:00' },
  thursday: { open: '08:00', close: '18:00' },
  friday: { open: '08:00', close: '18:00' },
  saturday: null,
  sunday: null,
}

const UNIT = {
  org_id: 't1',
  id: 'u1',
  timezone: 'America/Sao_Paulo',
  agenda: { mode: 'fixed', businessHours: WEEKDAY_HOURS },
}

function seed(extra: Record<string, Record<string, unknown>[]>) {
  const store = memoryTables({ orgs: [{ org_id: 't1' }], units: [UNIT], ...extra })
  mocks.db.current = store.db
  return store.tables
}

async function run(now: string): Promise<number> {
  const res = await GET(new Request(`http://localhost/api/cron/daily-notifications?now=${now}`))
  const body: unknown = await res.json()
  return typeof body === 'object' &&
    body !== null &&
    'created' in body &&
    typeof body.created === 'number'
    ? body.created
    : -1
}

function subscription(endAt: string) {
  return {
    org_id: 't1',
    id: 's1',
    customer_id: 'c1',
    status: 'active',
    current_period: { startAt: '2026-05-01T03:00:00Z', endAt },
  }
}

describe('daily notifications cron', () => {
  beforeEach(() => {
    mocks.db.current = null
  })

  it('creates a birthday notification for the matching customer', async () => {
    const tables = seed({
      customers: [
        { org_id: 't1', id: 'c1', user_id: 'user-1' },
        { org_id: 't1', id: 'c2', user_id: 'user-2' },
      ],
      users: [
        { uid: 'user-1', birth_date: '1990-06-02' },
        { uid: 'user-2', birth_date: '1985-12-25' },
      ],
    })

    expect(await run('2026-06-02T10:15:00.000Z')).toBe(1)
    expect(tables['notifications']).toEqual([
      expect.objectContaining({
        type: 'birthday',
        customer_id: 'c1',
        unit_id: 'u1',
        source: 'cron',
      }),
    ])
    expect(tables['notifications']?.[0]?.['valid_until']).toBeTruthy()
  })

  it.each([
    ['subscription_expiring_tomorrow', '2026-06-03T03:00:00Z'],
    ['subscription_expired', '2026-06-01T03:00:00Z'],
    ['subscription_overdue_followup', '2026-05-26T03:00:00Z'],
  ])('creates %s', async (type, endAt) => {
    const tables = seed({ subscriptions: [subscription(endAt)] })

    expect(await run('2026-06-02T10:15:00.000Z')).toBe(1)
    expect(tables['notifications']).toEqual([
      expect.objectContaining({ type, subscription_id: 's1', customer_id: 'c1' }),
    ])
  })

  it('is idempotent: a second run does not duplicate', async () => {
    const tables = seed({ subscriptions: [subscription('2026-06-03T03:00:00Z')] })

    expect(await run('2026-06-02T10:15:00.000Z')).toBe(1)
    expect(await run('2026-06-02T10:20:00.000Z')).toBe(0)
    expect(tables['notifications']).toHaveLength(1)
  })

  it('skips a unit outside its processing window', async () => {
    const tables = seed({
      customers: [{ org_id: 't1', id: 'c1', user_id: 'user-1' }],
      users: [{ uid: 'user-1', birth_date: '1990-06-02' }],
    })

    expect(await run('2026-06-02T14:00:00.000Z')).toBe(0)
    expect(tables['notifications'] ?? []).toHaveLength(0)
  })
})
