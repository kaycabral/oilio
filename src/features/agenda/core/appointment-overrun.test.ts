import { describe, expect, it } from 'vitest'

import { overrunConflictIds } from './appointment-overrun'

const base = {
  memberOperationId: 'mo-1',
  status: 'scheduled' as const,
}

describe('overrunConflictIds', () => {
  it('flags an extended appointment that reaches the next customer', () => {
    const ids = overrunConflictIds([
      {
        ...base,
        id: 'late',
        status: 'in_service',
        startAt: '2030-01-07T13:00:00.000Z',
        endAt: '2030-01-07T13:30:00.000Z',
        endedAt: '2030-01-07T13:45:00.000Z',
      },
      {
        ...base,
        id: 'next',
        startAt: '2030-01-07T13:30:00.000Z',
        endAt: '2030-01-07T14:00:00.000Z',
      },
    ])
    expect([...ids]).toEqual(['late'])
  })

  it('ignores extensions into a free slot, other professionals and settled appointments', () => {
    const late = {
      ...base,
      id: 'late',
      status: 'in_service' as const,
      startAt: '2030-01-07T13:00:00.000Z',
      endAt: '2030-01-07T13:30:00.000Z',
      endedAt: '2030-01-07T13:45:00.000Z',
    }
    expect(overrunConflictIds([late]).size).toBe(0)
    expect(
      overrunConflictIds([
        late,
        {
          ...base,
          id: 'other-pro',
          memberOperationId: 'mo-2',
          startAt: '2030-01-07T13:30:00.000Z',
          endAt: '2030-01-07T14:00:00.000Z',
        },
        {
          ...base,
          id: 'cancelled',
          status: 'cancelled',
          startAt: '2030-01-07T13:30:00.000Z',
          endAt: '2030-01-07T14:00:00.000Z',
        },
      ]).size,
    ).toBe(0)
  })

  it('does not flag an appointment that ended early or is no longer in service', () => {
    expect(
      overrunConflictIds([
        {
          ...base,
          id: 'early',
          status: 'completed',
          startAt: '2030-01-07T13:00:00.000Z',
          endAt: '2030-01-07T13:30:00.000Z',
          endedAt: '2030-01-07T13:20:00.000Z',
        },
        {
          ...base,
          id: 'done-late',
          status: 'completed',
          startAt: '2030-01-07T14:00:00.000Z',
          endAt: '2030-01-07T14:30:00.000Z',
          endedAt: '2030-01-07T14:45:00.000Z',
        },
        {
          ...base,
          id: 'next',
          startAt: '2030-01-07T14:30:00.000Z',
          endAt: '2030-01-07T15:00:00.000Z',
        },
      ]).size,
    ).toBe(0)
  })
})
