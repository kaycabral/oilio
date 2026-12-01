import { callsOf, fakeDb, type FakeQuery } from '@/shared/db/test/fake-db'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  rows: vi.fn<(query: FakeQuery) => Record<string, unknown>[]>(() => []),
  db: { current: null as ReturnType<typeof fakeDb> | null },
}))

vi.mock('server-only', () => ({}))
vi.mock('@/shared/db/client', () => ({
  sessionDb: () => {
    mocks.db.current = fakeDb((q) => mocks.rows(q))
    return Promise.resolve(mocks.db.current)
  },
}))

import {
  listAppointmentsByMemberOperationId,
  listMemberOperationAppointmentsInRange,
  listUnitAppointmentsInRange,
} from './appointment-read'

const APPOINTMENT_ROW = {
  org_id: 'org-1',
  id: 'apt-1',
  unit_id: 'u1',
  member_id: 'org-1_user-1',
  member_operation_id: 'pro-1',
  customer_id: 'c1',
  service_id: 'svc-1',
  customer_user_id: 'user-9',
  member_operator_user_id: 'user-1',
  start_at: '2026-06-10T14:00:00.000Z',
  end_at: '2026-06-10T14:30:00.000Z',
  status: 'scheduled',
  service_price_cents_snapshot: 5000,
  service_duration_minutes_snapshot: 30,
  commission_snapshot: null,
  cancellation_policy_snapshot: null,
  attribution: null,
  tracking: null,
  created_at: '2026-06-01T00:00:00.000Z',
  updated_at: '2026-06-01T00:00:00.000Z',
}

const RANGE = { startUtc: '2026-06-10T00:00:00.000Z', endUtc: '2026-06-10T23:59:59.999Z' }

function lastQuery(): FakeQuery | undefined {
  return mocks.db.current?.queries.at(-1)
}

beforeEach(() => {
  mocks.rows.mockReset()
  mocks.rows.mockReturnValue([])
})

describe('listAppointmentsByMemberOperationId', () => {
  it('maps the typed appointments rows', async () => {
    mocks.rows.mockReturnValue([APPOINTMENT_ROW])
    const appts = await listAppointmentsByMemberOperationId('org-1', 'pro-1')
    expect(appts).toHaveLength(1)
    expect(appts[0]).toMatchObject({
      id: 'apt-1',
      memberOperationId: 'pro-1',
      status: 'scheduled',
      unitId: 'u1',
    })
  })

  it('returns empty when the memberOperation has none', async () => {
    expect(await listAppointmentsByMemberOperationId('org-1', 'pro-1')).toHaveLength(0)
  })
})

describe('listUnitAppointmentsInRange', () => {
  it('excludes cancelled by default (AC-01) and filters nothing else on status (AC-02)', async () => {
    await listUnitAppointmentsInRange('org-1', 'u1', RANGE)
    const query = lastQuery()
    expect(callsOf(query, 'neq')).toEqual([['status', 'cancelled']])
    expect(callsOf(query, 'eq').some(([column]) => column === 'status')).toBe(false)
  })

  it('includes cancelled when the toggle is on (AC-03)', async () => {
    await listUnitAppointmentsInRange('org-1', 'u1', RANGE, { includeCancelled: true })
    expect(callsOf(lastQuery(), 'neq')).toEqual([])
  })

  it('narrows to one professional when memberOperationId is given', async () => {
    await listUnitAppointmentsInRange('org-1', 'u1', RANGE, { memberOperationId: 'pro-1' })
    expect(callsOf(lastQuery(), 'eq')).toContainEqual(['member_operation_id', 'pro-1'])
  })

  it('maps the typed rows the read returns', async () => {
    mocks.rows.mockReturnValue([APPOINTMENT_ROW])
    const appts = await listUnitAppointmentsInRange('org-1', 'u1', RANGE)
    expect(appts[0]).toMatchObject({ id: 'apt-1', unitId: 'u1', status: 'scheduled' })
  })
})

describe('listMemberOperationAppointmentsInRange (#1313 — cross-unit)', () => {
  it('filters by member_operation_id and NOT by unit_id (the whole point)', async () => {
    await listMemberOperationAppointmentsInRange('org-1', 'pro-1', RANGE)
    const query = lastQuery()
    expect(callsOf(query, 'eq')).toEqual([
      ['org_id', 'org-1'],
      ['member_operation_id', 'pro-1'],
    ])
    expect(callsOf(query, 'gte')).toEqual([['start_at', RANGE.startUtc]])
    expect(callsOf(query, 'lte')).toEqual([['start_at', RANGE.endUtc]])
    expect(callsOf(query, 'neq')).toEqual([['status', 'cancelled']])
  })

  it('maps the typed rows the read returns', async () => {
    mocks.rows.mockReturnValue([APPOINTMENT_ROW])
    const appts = await listMemberOperationAppointmentsInRange('org-1', 'pro-1', RANGE)
    expect(appts[0]).toMatchObject({ id: 'apt-1', memberOperationId: 'pro-1', status: 'scheduled' })
  })
})
