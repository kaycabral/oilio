import type { AgendaBlock } from '@/domain'
import { describe, expect, it } from 'vitest'
import { blockedIntervalsForDay } from './reschedule-blocks'

const base = { orgId: 'org', unitId: 'unit', reason: '', createdAt: '', updatedAt: '' }

const blocks: AgendaBlock[] = [
  {
    ...base,
    id: 'lunch',
    kind: 'recurring',
    memberOperationId: null,
    weekday: 'monday',
    open: '12:00',
    close: '13:00',
    startAt: null,
    endAt: null,
  },
  {
    ...base,
    id: 'mine',
    kind: 'one_off',
    weekday: null,
    open: null,
    close: null,
    memberOperationId: 'mo-a',
    startAt: '2030-01-06T20:00:00.000Z',
    endAt: '2030-01-07T15:00:00.000Z',
  },
  {
    ...base,
    id: 'theirs',
    kind: 'one_off',
    weekday: null,
    open: null,
    close: null,
    memberOperationId: 'mo-b',
    startAt: '2030-01-07T18:00:00.000Z',
    endAt: '2030-01-08T03:00:00.000Z',
  },
]

describe('blockedIntervalsForDay', () => {
  it('turns the blocks that hold the professional into busy intervals', () => {
    expect(
      blockedIntervalsForDay({
        blocks,
        memberOperationId: 'mo-a',
        date: '2030-01-07',
        timezone: 'America/Sao_Paulo',
      }),
    ).toEqual([
      {
        id: 'block:lunch',
        memberOperationId: 'mo-a',
        startAt: '2030-01-07T15:00:00.000Z',
        endAt: '2030-01-07T16:00:00.000Z',
        status: 'blocked',
      },
      {
        id: 'block:mine',
        memberOperationId: 'mo-a',
        startAt: '2030-01-07T03:00:00.000Z',
        endAt: '2030-01-07T15:00:00.000Z',
        status: 'blocked',
      },
    ])
  })

  it('runs a block that crosses midnight to the end of the day', () => {
    expect(
      blockedIntervalsForDay({
        blocks,
        memberOperationId: 'mo-b',
        date: '2030-01-07',
        timezone: 'America/Sao_Paulo',
      }).map((b) => [b.id, b.endAt]),
    ).toEqual([
      ['block:lunch', '2030-01-07T16:00:00.000Z'],
      ['block:theirs', '2030-01-08T02:59:59.999Z'],
    ])
  })
})
