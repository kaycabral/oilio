import { memoryTables } from '@/features/notifications/adapters/memory-tables'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const db: { current: unknown } = { current: null }
  return { db }
})

vi.mock('server-only', () => ({}))
vi.mock('@/shared/api-flags', () => ({ flagNotFound: () => null }))
vi.mock('@/shared/cron-auth', () => ({ isAuthorizedCron: () => true }))
vi.mock('@/shared/db/service', () => ({ serviceDb: () => mocks.db.current }))

import { GET } from './route'

function seed(startAt: string) {
  const store = memoryTables({
    orgs: [{ org_id: 't1' }],
    units: [{ org_id: 't1', id: 'u1' }],
    orders: [{ org_id: 't1', id: 'o1', status: 'open', appointment_id: 'a1' }],
    appointments: [
      {
        org_id: 't1',
        id: 'a1',
        unit_id: 'u1',
        start_at: startAt,
        service_duration_minutes_snapshot: 30,
      },
    ],
  })
  mocks.db.current = store.db
  return store.tables
}

describe('hourly notifications cron', () => {
  it('creates order_stale once the service ended past the threshold', async () => {
    vi.useFakeTimers({ now: new Date('2026-06-02T15:00:00.000Z') })
    const tables = seed('2026-06-02T12:00:00.000Z')

    await GET(new Request('http://localhost/api/cron/hourly-notifications'))

    expect(tables['notifications']).toEqual([
      expect.objectContaining({ type: 'order_stale', appointment_id: 'a1', unit_id: 'u1' }),
    ])
    vi.useRealTimers()
  })

  it('does not create order_stale before the threshold', async () => {
    vi.useFakeTimers({ now: new Date('2026-06-02T13:00:00.000Z') })
    const tables = seed('2026-06-02T12:00:00.000Z')

    await GET(new Request('http://localhost/api/cron/hourly-notifications'))

    expect(tables['notifications'] ?? []).toHaveLength(0)
    vi.useRealTimers()
  })
})
