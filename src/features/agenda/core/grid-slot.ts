import { type BlockSegment, type HoursRange, hhmmToMinutes } from '@/domain'

export type GridWindow = { startHour: number; endHour: number; minutePx: number }

const DEFAULT_PREVIEW_MINUTES = 30

/** @remarks Size of the new-appointment preview before a service is picked: the typical 30-minute service, never smaller than one slot. */
export function previewMinutes(slotMinutes: number): number {
  return Math.max(slotMinutes, DEFAULT_PREVIEW_MINUTES)
}

/** @remarks The slot (minutes from midnight) under a point `offsetPx` from the grid top, snapped down to the slot size. */
export function slotAtOffset(offsetPx: number, slotMinutes: number, grid: GridWindow): number {
  const startMin = grid.startHour * 60
  const lastMin = grid.endHour * 60 - slotMinutes
  const raw = startMin + Math.max(0, offsetPx) / grid.minutePx
  const snapped = startMin + Math.floor((raw - startMin) / slotMinutes) * slotMinutes
  return Math.min(lastMin, snapped)
}

/** @remarks Whether a new appointment may start at `startMin`: inside business hours (when configured) and outside every block. */
export function isBookableSlot(args: {
  startMin: number
  slotMinutes: number
  dayHours: readonly HoursRange[]
  hasBusinessHours: boolean
  blockSegments: readonly BlockSegment[]
}): boolean {
  const { startMin, slotMinutes, dayHours, hasBusinessHours, blockSegments } = args
  const endMin = startMin + slotMinutes
  if (hasBusinessHours) {
    const open = dayHours.some(
      (r) => hhmmToMinutes(r.open) <= startMin && endMin <= hhmmToMinutes(r.close),
    )
    if (!open) return false
  }
  return !blockSegments.some((b) => b.startMin < endMin && startMin < b.endMin)
}

/** @remarks Drops the grid times whose `[start, start + duration)` touches a block of the professional (or of the whole unit). */
export function filterGridByBlocks(
  grid: readonly string[],
  blockSegments: readonly BlockSegment[],
  memberOperationId: string,
  durationMinutes: number,
): string[] {
  const relevant = blockSegments.filter(
    (b) => b.memberOperationId === null || b.memberOperationId === memberOperationId,
  )
  if (relevant.length === 0 || durationMinutes <= 0) return [...grid]
  return grid.filter((t) => {
    const start = hhmmToMinutes(t)
    const end = start + durationMinutes
    return !relevant.some((b) => b.startMin < end && start < b.endMin)
  })
}

/** @remarks Walks from `anchorMin` toward `targetMin` one slot at a time and returns the farthest slot reachable without crossing an unbookable one. */
export function extendRange(
  anchorMin: number,
  targetMin: number,
  slotMinutes: number,
  bookable: (min: number) => boolean,
): number {
  const step = targetMin >= anchorMin ? slotMinutes : -slotMinutes
  let reached = anchorMin
  for (let m = anchorMin + step; step > 0 ? m <= targetMin : m >= targetMin; m += step) {
    if (!bookable(m)) break
    reached = m
  }
  return reached
}

/** @remarks The `[start, end)` minutes a drag between two slots covers; a press that never moved covers the default preview length, cut short at the first unbookable slot. */
export function dragRange(args: {
  anchorMin: number
  currentMin: number
  moved: boolean
  slotMinutes: number
  bookable: (min: number) => boolean
}): { startMin: number; endMin: number } {
  const { anchorMin, currentMin, moved, slotMinutes, bookable } = args
  if (!moved) {
    const last = extendRange(
      anchorMin,
      anchorMin + previewMinutes(slotMinutes) - slotMinutes,
      slotMinutes,
      bookable,
    )
    return { startMin: anchorMin, endMin: last + slotMinutes }
  }
  return {
    startMin: Math.min(anchorMin, currentMin),
    endMin: Math.max(anchorMin, currentMin) + slotMinutes,
  }
}
