import type { BlockSegment } from '@/domain'
import { describe, expect, it } from 'vitest'
import {
  dragRange,
  extendRange,
  filterGridByBlocks,
  isBookableSlot,
  slotAtOffset,
} from './grid-slot'

describe('extendRange', () => {
  const freeUntil11 = (min: number) => min < 11 * 60

  it('reaches the target through free slots, both directions', () => {
    expect(extendRange(600, 630, 15, () => true)).toBe(630)
    expect(extendRange(600, 570, 15, () => true)).toBe(570)
  })

  it('stops before the first busy slot', () => {
    expect(extendRange(10 * 60, 12 * 60, 15, freeUntil11)).toBe(10 * 60 + 45)
  })
})

describe('dragRange', () => {
  const free = () => true

  it('covers anchor to pointer, whichever way the drag went', () => {
    expect(
      dragRange({ anchorMin: 600, currentMin: 645, moved: true, slotMinutes: 15, bookable: free }),
    ).toEqual({ startMin: 600, endMin: 660 })
    expect(
      dragRange({ anchorMin: 600, currentMin: 570, moved: true, slotMinutes: 15, bookable: free }),
    ).toEqual({ startMin: 570, endMin: 615 })
  })

  it('a plain press covers the default preview, cut at a busy slot', () => {
    expect(
      dragRange({ anchorMin: 600, currentMin: 600, moved: false, slotMinutes: 15, bookable: free }),
    ).toEqual({ startMin: 600, endMin: 630 })
    expect(
      dragRange({
        anchorMin: 600,
        currentMin: 600,
        moved: false,
        slotMinutes: 15,
        bookable: (m) => m < 615,
      }),
    ).toEqual({ startMin: 600, endMin: 615 })
  })
})

const GRID = { startHour: 6, endHour: 22, minutePx: 1 }

function block(overrides: Partial<BlockSegment> = {}): BlockSegment {
  return {
    blockId: 'b1',
    memberOperationId: null,
    reason: 'Almoço',
    startMin: 12 * 60,
    endMin: 13 * 60,
    ...overrides,
  }
}

describe('slotAtOffset', () => {
  it('snaps the tapped point down to the slot that contains it', () => {
    expect(slotAtOffset(0, 30, GRID)).toBe(6 * 60)
    expect(slotAtOffset(29, 30, GRID)).toBe(6 * 60)
    expect(slotAtOffset(30, 30, GRID)).toBe(6 * 60 + 30)
    expect(slotAtOffset(8 * 60 + 14, 15, GRID)).toBe(14 * 60)
  })

  it('scales by the pixels per minute of the grid', () => {
    expect(slotAtOffset(64, 15, { ...GRID, minutePx: 16 / 15 })).toBe(6 * 60 + 60)
  })

  it('clamps to the first and the last slot of the grid', () => {
    expect(slotAtOffset(-10, 30, GRID)).toBe(6 * 60)
    expect(slotAtOffset(10_000, 30, GRID)).toBe(22 * 60 - 30)
  })
})

describe('isBookableSlot', () => {
  const base = {
    slotMinutes: 30,
    dayHours: [{ open: '09:00', close: '18:00' }],
    hasBusinessHours: true,
    blockSegments: [] as BlockSegment[],
  }

  it('accepts a slot inside business hours', () => {
    expect(isBookableSlot({ ...base, startMin: 9 * 60 })).toBe(true)
    expect(isBookableSlot({ ...base, startMin: 17 * 60 + 30 })).toBe(true)
  })

  it('rejects a slot outside business hours or on a closed day', () => {
    expect(isBookableSlot({ ...base, startMin: 8 * 60 + 30 })).toBe(false)
    expect(isBookableSlot({ ...base, startMin: 18 * 60 })).toBe(false)
    expect(isBookableSlot({ ...base, dayHours: [], startMin: 10 * 60 })).toBe(false)
  })

  it('treats the whole day as open when the unit has no business hours', () => {
    expect(isBookableSlot({ ...base, hasBusinessHours: false, startMin: 6 * 60 })).toBe(true)
  })

  it('rejects a slot that touches a block', () => {
    const blocks = [block()]
    expect(isBookableSlot({ ...base, blockSegments: blocks, startMin: 12 * 60 + 30 })).toBe(false)
    expect(isBookableSlot({ ...base, blockSegments: blocks, startMin: 11 * 60 + 30 })).toBe(true)
    expect(isBookableSlot({ ...base, blockSegments: blocks, startMin: 13 * 60 })).toBe(true)
  })
})

describe('filterGridByBlocks', () => {
  const grid = ['11:00', '11:30', '12:00', '12:30', '13:00']

  it('drops times whose duration runs into a unit-wide block', () => {
    expect(filterGridByBlocks(grid, [block()], 'p1', 60)).toEqual(['11:00', '13:00'])
  })

  it('applies a professional block only to that professional', () => {
    const own = [block({ memberOperationId: 'p2' })]
    expect(filterGridByBlocks(grid, own, 'p1', 30)).toEqual(grid)
    expect(filterGridByBlocks(grid, own, 'p2', 30)).toEqual(['11:00', '11:30', '13:00'])
  })

  it('returns the grid untouched without blocks or duration', () => {
    expect(filterGridByBlocks(grid, [], 'p1', 30)).toEqual(grid)
    expect(filterGridByBlocks(grid, [block()], 'p1', 0)).toEqual(grid)
  })
})
