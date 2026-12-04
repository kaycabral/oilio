import { fromOrgTime } from '@/domain'
import { describe, expect, it } from 'vitest'
import {
  buildAppointmentWhatsappLink,
  endTimeOptions,
  filterGridByBusy,
  gridTimeOptions,
  initialRangeMinutes,
  resolveInitialDateTime,
  resolveStartTimePicker,
} from './appointment-dialog'

const TZ = 'America/Sao_Paulo'
const apptArgs = {
  appointment: {
    customerId: 'c1',
    serviceId: 's1',
    memberOperationId: 'p1',
    startAt: '2026-06-15T13:00:00.000Z',
  },
  customers: [{ id: 'c1', name: 'Ana', mobile: '5511999990000' }],
  services: [{ id: 's1', name: 'Corte' }],
  memberOperations: [{ id: 'p1', name: 'Bruno' }],
  timezone: TZ,
  confirmationTemplate:
    'Oi {{customerName}}, seu {{serviceName}} com {{memberOperationName}} em {{date}} às {{time}} ({{businessName}}).',
  businessName: 'Salão X',
}

describe('buildAppointmentWhatsappLink', () => {
  it('returns null for a new appointment (none passed)', () => {
    expect(buildAppointmentWhatsappLink({ ...apptArgs, appointment: null })).toBeNull()
    expect(buildAppointmentWhatsappLink({ ...apptArgs, appointment: undefined })).toBeNull()
  })

  it('returns null when the customer no longer resolves', () => {
    expect(buildAppointmentWhatsappLink({ ...apptArgs, customers: [] })).toBeNull()
  })

  it('builds a wa.me link with the rendered confirmation message', () => {
    const link = buildAppointmentWhatsappLink(apptArgs)
    expect(link).not.toBeNull()
    expect(link).toContain('5511999990000')
    const decoded = decodeURIComponent(link!)
    expect(decoded).toContain('Ana')
    expect(decoded).toContain('Corte')
    expect(decoded).toContain('Bruno')
    expect(decoded).toContain('Salão X')
    expect(decoded).toContain('15/06/2026')
    expect(decoded).toContain('10:00')
  })

  it('still builds the link when service/memberOperation are missing (optional fields)', () => {
    const link = buildAppointmentWhatsappLink({ ...apptArgs, services: [], memberOperations: [] })
    expect(link).not.toBeNull()
    expect(decodeURIComponent(link!)).toContain('Ana')
  })
})

describe('resolveInitialDateTime', () => {
  it('uses the clicked date + default time for a new appointment', () => {
    expect(resolveInitialDateTime(null, '2026-07-01', '14:30', TZ)).toEqual({
      date: '2026-07-01',
      startTime: '14:30',
    })
  })

  it('falls back to 09:00 when no default time is given', () => {
    expect(resolveInitialDateTime(undefined, '2026-07-01', undefined, TZ)).toEqual({
      date: '2026-07-01',
      startTime: '09:00',
    })
  })

  it('reads the appointment start (converted to org tz) in edit mode', () => {
    expect(
      resolveInitialDateTime({ startAt: '2026-06-15T13:00:00.000Z' }, '2026-01-01', '08:00', TZ),
    ).toEqual({
      date: '2026-06-15',
      startTime: '10:00',
    })
  })
})

describe('gridTimeOptions', () => {
  it('steps a single range by slotMinutes, last start fits the duration', () => {
    expect(gridTimeOptions([{ open: '09:00', close: '11:00' }], 30, 30)).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
    ])
  })

  it('trims the tail when the service overruns the close', () => {
    expect(gridTimeOptions([{ open: '09:00', close: '11:00' }], 30, 60)).toEqual([
      '09:00',
      '09:30',
      '10:00',
    ])
  })

  it('covers split shifts as one ascending, de-duped list', () => {
    expect(
      gridTimeOptions(
        [
          { open: '09:00', close: '10:00' },
          { open: '14:00', close: '15:00' },
        ],
        30,
        30,
      ),
    ).toEqual(['09:00', '09:30', '14:00', '14:30'])
  })

  it('returns no options for a closed day', () => {
    expect(gridTimeOptions([], 30, 30)).toEqual([])
  })

  it('returns no options for a non-positive grid', () => {
    expect(gridTimeOptions([{ open: '09:00', close: '12:00' }], 0, 30)).toEqual([])
  })

  it('returns no options for a non-positive duration', () => {
    expect(gridTimeOptions([{ open: '09:00', close: '12:00' }], 30, 0)).toEqual([])
  })

  it('respects a finer granularity', () => {
    expect(gridTimeOptions([{ open: '09:00', close: '10:00' }], 15, 15)).toEqual([
      '09:00',
      '09:15',
      '09:30',
      '09:45',
    ])
  })

  describe('pastCutoff (#1314 — drop past slots on the current day)', () => {
    const DATE = '2026-07-01'
    const nowMs = new Date(fromOrgTime({ date: DATE, hour: 10, minute: 0 }, TZ)).getTime()

    it('omits slots before nowMs, keeps the rest', () => {
      expect(
        gridTimeOptions([{ open: '09:00', close: '12:00' }], 30, 30, {
          date: DATE,
          timezone: TZ,
          nowMs,
        }),
      ).toEqual(['10:00', '10:30', '11:00', '11:30'])
    })

    it('keeps the slot whose start equals nowMs (>= cutoff)', () => {
      const opts = gridTimeOptions([{ open: '09:00', close: '12:00' }], 30, 30, {
        date: DATE,
        timezone: TZ,
        nowMs,
      })
      expect(opts).toContain('10:00')
      expect(opts).not.toContain('09:30')
    })

    it('is unchanged when no cutoff is passed (retro-compatible)', () => {
      expect(gridTimeOptions([{ open: '09:00', close: '11:00' }], 30, 30)).toEqual([
        '09:00',
        '09:30',
        '10:00',
        '10:30',
      ])
    })
  })
})

describe('resolveStartTimePicker (#1314 — NEW never preselects a past slot)', () => {
  const GRID = ['10:00', '10:30', '11:00']

  it('NEW preselects the tapped slot, or the next free one when it is taken', () => {
    const at = (preferredStartTime: string) =>
      resolveStartTimePicker({
        grid: GRID,
        editMode: false,
        initialStartTime: preferredStartTime,
        keepInitial: true,
        preferredStartTime,
      }).defaultValue
    expect(at('10:30')).toBe('10:30')
    expect(at('10:15')).toBe('10:30')
    expect(at('12:00')).toBe('10:00')
  })

  it('NEW defaults to the first grid slot and never re-injects the fallback', () => {
    const r = resolveStartTimePicker({
      grid: GRID,
      editMode: false,
      initialStartTime: '09:00',
      keepInitial: true,
    })
    expect(r.options).toEqual(['10:00', '10:30', '11:00'])
    expect(r.options).not.toContain('09:00')
    expect(r.defaultValue).toBe('10:00')
  })

  it('NEW with an empty grid has no default (nothing to offer)', () => {
    const r = resolveStartTimePicker({
      grid: [],
      editMode: false,
      initialStartTime: '09:00',
      keepInitial: true,
    })
    expect(r.options).toEqual([])
    expect(r.defaultValue).toBeUndefined()
  })

  it('EDIT re-injects the appointment start when it fell off the grid', () => {
    const r = resolveStartTimePicker({
      grid: GRID,
      editMode: true,
      initialStartTime: '08:00',
      keepInitial: true,
    })
    expect(r.options).toEqual(['08:00', '10:00', '10:30', '11:00'])
    expect(r.defaultValue).toBe('08:00')
  })

  it('EDIT keeps the on-grid start as default without duplicating it', () => {
    const r = resolveStartTimePicker({
      grid: GRID,
      editMode: true,
      initialStartTime: '10:30',
      keepInitial: true,
    })
    expect(r.options).toEqual(['10:00', '10:30', '11:00'])
    expect(r.defaultValue).toBe('10:30')
  })

  it('EDIT does not re-inject when the day changed (keepInitial false)', () => {
    const r = resolveStartTimePicker({
      grid: GRID,
      editMode: true,
      initialStartTime: '08:00',
      keepInitial: false,
    })
    expect(r.options).toEqual(['10:00', '10:30', '11:00'])
  })
})

describe('filterGridByBusy (#1318 — omit slots the professional is already busy in)', () => {
  const DATE = '2026-06-15'
  const GRID = ['09:00', '09:30', '10:00', '10:30', '11:00']
  const busyAt10 = {
    id: 'a1',
    memberOperationId: 'p1',
    startAt: fromOrgTime({ date: DATE, hour: 10, minute: 0 }, TZ),
    endAt: fromOrgTime({ date: DATE, hour: 10, minute: 30 }, TZ),
    status: 'scheduled',
  }

  it('drops the exact overlapping slot, keeping back-to-back neighbours (half-open)', () => {
    expect(
      filterGridByBusy(GRID, [busyAt10], { date: DATE, timezone: TZ, durationMinutes: 30 }),
    ).toEqual(['09:00', '09:30', '10:30', '11:00'])
  })

  it('drops every slot a longer service would overrun into the busy window', () => {
    expect(
      filterGridByBusy(GRID, [busyAt10], { date: DATE, timezone: TZ, durationMinutes: 60 }),
    ).toEqual(['09:00', '10:30', '11:00'])
  })

  it('ignores cancelled appointments', () => {
    const cancelled = { ...busyAt10, status: 'cancelled' }
    expect(
      filterGridByBusy(GRID, [cancelled], { date: DATE, timezone: TZ, durationMinutes: 30 }),
    ).toEqual(GRID)
  })

  it('keeps the appointment being edited (excludeAppointmentId)', () => {
    expect(
      filterGridByBusy(GRID, [busyAt10], {
        date: DATE,
        timezone: TZ,
        durationMinutes: 30,
        excludeAppointmentId: 'a1',
      }),
    ).toEqual(GRID)
  })

  it('is a no-op when there is no busy interval', () => {
    expect(filterGridByBusy(GRID, [], { date: DATE, timezone: TZ, durationMinutes: 30 })).toEqual(
      GRID,
    )
  })

  it('returns a copy, never the same reference', () => {
    const out = filterGridByBusy(GRID, [], { date: DATE, timezone: TZ, durationMinutes: 30 })
    expect(out).not.toBe(GRID)
  })
})

describe('endTimeOptions', () => {
  const base = {
    slotMinutes: 15,
    dayHours: [{ open: '09:00', close: '12:00' }],
    busy: [],
    blockSegments: [],
    memberOperationId: 'p1',
    date: '2026-06-15',
    timezone: TZ,
  }

  it('lists every slot step after the start up to closing', () => {
    expect(endTimeOptions({ ...base, startTime: '11:00' })).toEqual([
      '11:15',
      '11:30',
      '11:45',
      '12:00',
    ])
  })

  it('stops at the next appointment of the professional', () => {
    const options = endTimeOptions({
      ...base,
      startTime: '10:00',
      busy: [
        {
          id: 'a1',
          memberOperationId: 'p1',
          status: 'scheduled',
          startAt: fromOrgTime({ date: '2026-06-15', hour: 10, minute: 45 }, TZ),
          endAt: fromOrgTime({ date: '2026-06-15', hour: 11, minute: 15 }, TZ),
        },
      ],
    })
    expect(options).toEqual(['10:15', '10:30', '10:45'])
  })

  it('stops at a block of the professional or the unit, ignoring other professionals', () => {
    const block = { blockId: 'b', reason: '', startMin: 10 * 60 + 30, endMin: 11 * 60 }
    expect(
      endTimeOptions({
        ...base,
        startTime: '10:00',
        blockSegments: [{ ...block, memberOperationId: null }],
      }),
    ).toEqual(['10:15', '10:30'])
    expect(
      endTimeOptions({
        ...base,
        startTime: '11:30',
        blockSegments: [{ ...block, memberOperationId: 'p2' }],
      }),
    ).toEqual(['11:45', '12:00'])
  })
})

describe('initialRangeMinutes', () => {
  it('keeps the appointment length when editing', () => {
    expect(
      initialRangeMinutes(
        { startAt: '2026-06-15T13:00:00.000Z', endAt: '2026-06-15T14:10:00.000Z' },
        undefined,
        undefined,
      ),
    ).toBe(70)
  })

  it('uses the dragged range, else defers to the service', () => {
    expect(initialRangeMinutes(null, '10:00', '11:30')).toBe(90)
    expect(initialRangeMinutes(null, '10:00', undefined)).toBeNull()
  })
})
