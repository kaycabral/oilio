import {
  type AgendaBlock,
  type AppointmentForOverlap,
  fromOrgTime,
  getBlockSegmentsForDay,
  getOrgDayBoundsUtc,
} from '@/domain'

const MINUTES_PER_DAY = 24 * 60

function instantAt(date: string, minutes: number, timezone: string): string {
  if (minutes >= MINUTES_PER_DAY) return getOrgDayBoundsUtc(date, timezone).endUtc
  return fromOrgTime({ date, hour: Math.floor(minutes / 60), minute: minutes % 60 }, timezone)
}

/** @remarks The agenda blocks that hold a professional on `date`, as busy intervals for the reschedule grid. */
export function blockedIntervalsForDay(args: {
  blocks: readonly AgendaBlock[]
  memberOperationId: string
  date: string
  timezone: string
}): AppointmentForOverlap[] {
  return getBlockSegmentsForDay(args.blocks, args.date, args.timezone)
    .filter((s) => s.memberOperationId === null || s.memberOperationId === args.memberOperationId)
    .map((s) => ({
      id: `block:${s.blockId}`,
      memberOperationId: args.memberOperationId,
      startAt: instantAt(args.date, s.startMin, args.timezone),
      endAt: instantAt(args.date, s.endMin, args.timezone),
      status: 'blocked',
    }))
}
