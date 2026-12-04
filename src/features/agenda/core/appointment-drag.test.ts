import { describe, expect, it } from 'vitest'
import { canDropAppointment, dragTargetMin, isDraggableAppointment } from './appointment-drag'

const base = {
  durationMinutes: 30,
  nowMin: null,
  window: { startMin: 360, endMin: 1320 },
  dayHours: [{ open: '09:00', close: '18:00' }],
  hasBusinessHours: true,
  blockSegments: [
    { blockId: 'b', memberOperationId: null, reason: 'Almoço', startMin: 720, endMin: 780 },
  ],
  others: [{ startMin: 600, endMin: 660 }],
}

describe('isDraggableAppointment', () => {
  it('moves only future scheduled appointments', () => {
    expect(isDraggableAppointment({ status: 'scheduled' }, 600, null)).toBe(true)
    expect(isDraggableAppointment({ status: 'scheduled' }, 600, 590)).toBe(true)
    expect(isDraggableAppointment({ status: 'scheduled' }, 600, 600)).toBe(false)
    expect(isDraggableAppointment({ status: 'completed' }, 600, null)).toBe(false)
    expect(isDraggableAppointment({ status: 'cancelled' }, 600, null)).toBe(false)
  })
})

describe('dragTargetMin', () => {
  it('snaps the drag to the nearest slot', () => {
    const grid = { originMin: 600, slotMinutes: 15, minutePx: 1 }
    expect(dragTargetMin({ ...grid, deltaPx: 7 })).toBe(600)
    expect(dragTargetMin({ ...grid, deltaPx: 8 })).toBe(615)
    expect(dragTargetMin({ ...grid, deltaPx: -31 })).toBe(570)
  })
})

describe('canDropAppointment', () => {
  it('accepts a free span inside business hours', () => {
    expect(canDropAppointment({ ...base, startMin: 540 })).toBe(true)
    expect(canDropAppointment({ ...base, startMin: 690 })).toBe(true)
  })

  it('refuses overlaps, blocks, closed hours, the past and the grid edges', () => {
    expect(canDropAppointment({ ...base, startMin: 630 })).toBe(false)
    expect(canDropAppointment({ ...base, startMin: 705 })).toBe(false)
    expect(canDropAppointment({ ...base, startMin: 1065 })).toBe(false)
    expect(canDropAppointment({ ...base, startMin: 540, nowMin: 545 })).toBe(false)
    expect(
      canDropAppointment({ ...base, startMin: 1300, hasBusinessHours: false, dayHours: [] }),
    ).toBe(false)
  })
})
