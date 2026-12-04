'use client'

import {
  type Appointment,
  type BlockSegment,
  type CatalogServiceItem,
  type Customer,
  type HoursRange,
  type MemberOperation,
  type SlotMinutes,
  getTodayInOrgTz,
  hhmmToMinutes,
  minutesToHHmm,
  toOrgTime,
} from '@/domain'
import { canDropAppointment, isDraggableAppointment } from '@/features/agenda/core/appointment-drag'
import { isBookableSlot } from '@/features/agenda/core/grid-slot'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AgendaAppointmentCard } from './AgendaAppointmentCard'
import { AgendaSlotLayer } from './AgendaSlotLayer'

const GRID_START_HOUR = 6
const GRID_END_HOUR = 22
const TOTAL_MINUTES = (GRID_END_HOUR - GRID_START_HOUR) * 60
const MINUTE_PX = 16 / 15
const TOTAL_HEIGHT_PX = TOTAL_MINUTES * MINUTE_PX
const GRID_WINDOW = { startHour: GRID_START_HOUR, endHour: GRID_END_HOUR, minutePx: MINUTE_PX }
const NOW_ALIGN_TOLERANCE_PX = 8
const COLUMN_MIN_WIDTH = 'clamp(8.5rem, 40vw, 10rem)'

export type AgendaSlot = { memberOperationId: string; startTime: string }

function minutesNowInTz(tz: string): number {
  const { hour, minute } = toOrgTime(new Date().toISOString(), tz)
  return hour * 60 + minute
}

function nowScrollTop(nowMin: number): number {
  return Math.max(0, (nowMin - GRID_START_HOUR * 60 - 30) * MINUTE_PX)
}

function NowLine({ nowMin }: { nowMin: number | null }) {
  if (nowMin === null || nowMin < GRID_START_HOUR * 60 || nowMin >= GRID_END_HOUR * 60) return null
  return (
    <div
      role="separator"
      aria-label={`Agora, ${minutesToHHmm(nowMin)}`}
      className="bg-destructive before:bg-destructive pointer-events-none absolute right-0 left-0 z-[2] h-0.5 before:absolute before:top-1/2 before:-left-1 before:size-2 before:-translate-y-1/2 before:rounded-full"
      style={{ top: (nowMin - GRID_START_HOUR * 60) * MINUTE_PX - 1 }}
    />
  )
}

function useNowMinutes(timezone: string | null): number | null {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    if (!timezone) {
      setNow(null)
      return
    }
    const tick = () => setNow(minutesNowInTz(timezone))
    tick()
    const id = window.setInterval(tick, 30_000)
    return () => window.clearInterval(id)
  }, [timezone])
  return now
}

function minutesFromGridStart(iso: string, dayISO: string, tz: string): number {
  const { dateISO, hour, minute } = toOrgTime(iso, tz)
  if (dateISO !== dayISO) return -1
  return hour * 60 + minute - GRID_START_HOUR * 60
}

function formatTimeLabel(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function formatHHmm(iso: string, tz: string): string {
  const { hour, minute } = toOrgTime(iso, tz)
  return formatTimeLabel(hour, minute)
}

type Band = { top: number; height: number }

function computeOffHoursBands(dayHours: readonly HoursRange[], hasBusinessHours: boolean): Band[] {
  if (!hasBusinessHours) return []
  if (dayHours.length === 0) return [{ top: 0, height: TOTAL_HEIGHT_PX }]

  const gridStartMin = GRID_START_HOUR * 60
  const gridEndMin = GRID_END_HOUR * 60
  const clamp = (n: number) => Math.max(gridStartMin, Math.min(gridEndMin, n))
  const ranges = dayHours
    .map((r) => ({ open: clamp(hhmmToMinutes(r.open)), close: clamp(hhmmToMinutes(r.close)) }))
    .filter((r) => r.close > r.open)
    .sort((a, b) => a.open - b.open)

  const bands: Band[] = []
  let cursor = gridStartMin
  for (const r of ranges) {
    if (r.open > cursor) {
      bands.push({
        top: (cursor - gridStartMin) * MINUTE_PX,
        height: (r.open - cursor) * MINUTE_PX,
      })
    }
    cursor = Math.max(cursor, r.close)
  }
  if (cursor < gridEndMin) {
    bands.push({
      top: (cursor - gridStartMin) * MINUTE_PX,
      height: (gridEndMin - cursor) * MINUTE_PX,
    })
  }
  return bands
}

type SlotLane = { lane: number; lanes: number }

function computeSlotLanes(
  appts: { id: string; startMin: number; endMin: number }[],
): Map<string, SlotLane> {
  const result = new Map<string, SlotLane>()
  const ordered = [...appts].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)

  let cluster: { id: string; startMin: number; endMin: number; lane: number }[] = []
  let clusterEnd = -1

  const flush = () => {
    if (cluster.length === 0) return
    const lanes = Math.max(...cluster.map((c) => c.lane)) + 1
    for (const c of cluster) result.set(c.id, { lane: c.lane, lanes })
    cluster = []
    clusterEnd = -1
  }

  for (const a of ordered) {
    if (a.startMin >= clusterEnd && cluster.length > 0) flush()
    const taken = new Set(cluster.filter((c) => c.endMin > a.startMin).map((c) => c.lane))
    let lane = 0
    while (taken.has(lane)) lane++
    cluster.push({ ...a, lane })
    clusterEnd = Math.max(clusterEnd, a.endMin)
  }
  flush()
  return result
}

const STATUS_STYLES: Record<Appointment['status'], string> = {
  scheduled: 'bg-info-muted border-info/40 border-l-4 border-l-info text-info-muted-foreground',
  completed:
    'bg-success-muted border-success/40 border-l-4 border-l-success text-success-muted-foreground',
  cancelled: 'bg-muted border-muted-foreground/30 text-muted-foreground line-through opacity-60',
  no_show:
    'bg-destructive/10 border-destructive/40 border-l-4 border-l-destructive text-destructive',
}

export function AgendaGrid({
  memberOperations,
  appointments,
  customersById,
  servicesById,
  date,
  timezone,
  slotMinutes,
  dayHours,
  hasBusinessHours,
  blockSegments,
  onSelectAppointment,
  onSelectSlot,
  onMoveAppointment,
  selectedSlot = null,
  selectedDurationMinutes = null,
  scrollToNowKey = 0,
  onNowAlignedChange,
}: {
  memberOperations: MemberOperation[]
  appointments: Appointment[]
  customersById: Record<string, Customer>
  servicesById: Record<string, CatalogServiceItem>
  date: string
  timezone: string
  slotMinutes: SlotMinutes
  dayHours: readonly HoursRange[]
  hasBusinessHours: boolean
  blockSegments: readonly BlockSegment[]
  onSelectAppointment?: (appointment: Appointment) => void
  onSelectSlot?: (slot: AgendaSlot) => void
  onMoveAppointment?: (appointment: Appointment, startMin: number) => void
  selectedSlot?: AgendaSlot | null
  selectedDurationMinutes?: number | null
  scrollToNowKey?: number
  onNowAlignedChange?: (inView: boolean) => void
}) {
  const nowMin = useNowMinutes(date === getTodayInOrgTz(timezone) ? timezone : null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const scrolledForDate = useRef<string | null>(null)
  useEffect(() => {
    const el = scrollRef.current
    if (!el || scrolledForDate.current === date) return
    scrolledForDate.current = date
    const firstOpen = dayHours.map((r) => hhmmToMinutes(r.open)).sort((a, b) => a - b)[0]
    const nowMin = date === getTodayInOrgTz(timezone) ? minutesNowInTz(timezone) : null
    const anchorMin = nowMin ?? firstOpen ?? 8 * 60
    el.scrollTop = Math.max(0, (anchorMin - GRID_START_HOUR * 60 - 30) * MINUTE_PX)
  }, [date, timezone, dayHours])

  const handledScrollKey = useRef(scrollToNowKey)
  useEffect(() => {
    const el = scrollRef.current
    if (!el || handledScrollKey.current === scrollToNowKey || nowMin === null) return
    handledScrollKey.current = scrollToNowKey
    el.scrollTo({ top: nowScrollTop(nowMin), behavior: 'smooth' })
  }, [scrollToNowKey, nowMin])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !onNowAlignedChange) return
    const report = () => {
      if (nowMin === null) {
        onNowAlignedChange(false)
        return
      }
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
      const anchor = Math.min(maxScroll, nowScrollTop(nowMin))
      onNowAlignedChange(Math.abs(el.scrollTop - anchor) <= NOW_ALIGN_TOLERANCE_PX)
    }
    report()
    el.addEventListener('scroll', report, { passive: true })
    return () => el.removeEventListener('scroll', report)
  }, [nowMin, onNowAlignedChange])

  const apptsByMemberOperation = useMemo(() => {
    const map = new Map<string, Appointment[]>()
    for (const a of appointments) {
      const arr = map.get(a.memberOperationId) ?? []
      arr.push(a)
      map.set(a.memberOperationId, arr)
    }
    return map
  }, [appointments])

  const hourLabels = useMemo(() => {
    const labels: { top: number; label: string }[] = []
    for (let h = GRID_START_HOUR; h < GRID_END_HOUR; h++) {
      labels.push({
        top: (h - GRID_START_HOUR) * 60 * MINUTE_PX,
        label: formatTimeLabel(h, 0),
      })
    }
    return labels
  }, [])

  return (
    <div
      ref={scrollRef}
      data-slot="agenda-grid"
      className="border-border bg-background max-h-[calc(100dvh-13rem)] overflow-auto overscroll-x-contain rounded-md border md:max-h-[calc(100dvh-15rem)]"
    >
      <div
        className="grid min-w-full"
        style={{
          gridTemplateColumns: `3.5rem repeat(${memberOperations.length}, minmax(${COLUMN_MIN_WIDTH}, 1fr))`,
        }}
      >
        <div className="border-border bg-muted sticky top-0 left-0 z-30 border-r border-b" />
        {memberOperations.map((p) => (
          <div
            key={p.id}
            className="border-border bg-muted text-ui sticky top-0 z-20 flex items-center gap-2 truncate border-r border-b px-3 py-2 font-medium last:border-r-0"
            title={p.name}
          >
            <span className="truncate">{p.name}</span>
          </div>
        ))}

        <div
          className="border-border bg-background sticky left-0 z-10 border-r"
          style={{ height: TOTAL_HEIGHT_PX }}
        >
          {hourLabels.map((h, i) =>
            i === 0 ? null : (
              <div
                key={h.label}
                className="text-muted-foreground absolute right-0 left-0 -translate-y-1/2 pr-2 text-right text-xs tabular-nums"
                style={{ top: h.top }}
              >
                {h.label}
              </div>
            ),
          )}
        </div>

        {memberOperations.map((p) => (
          <MemberOperationColumn
            key={p.id}
            memberOperationName={p.name}
            onSelectSlot={
              onSelectSlot
                ? (startTime) => onSelectSlot({ memberOperationId: p.id, startTime })
                : undefined
            }
            nowMin={nowMin}
            selectedStartTime={
              selectedSlot?.memberOperationId === p.id ? selectedSlot.startTime : null
            }
            selectedDurationMinutes={selectedDurationMinutes}
            appointments={apptsByMemberOperation.get(p.id) ?? []}
            customersById={customersById}
            servicesById={servicesById}
            date={date}
            timezone={timezone}
            slotMinutes={slotMinutes}
            dayHours={dayHours}
            hasBusinessHours={hasBusinessHours}
            blockSegments={blockSegments.filter(
              (b) => b.memberOperationId === null || b.memberOperationId === p.id,
            )}
            onSelectAppointment={onSelectAppointment}
            onMoveAppointment={onMoveAppointment}
          />
        ))}
      </div>
    </div>
  )
}

function MemberOperationColumn({
  memberOperationName,
  onSelectSlot,
  selectedStartTime,
  selectedDurationMinutes,
  nowMin,
  appointments,
  customersById,
  servicesById,
  date,
  timezone,
  slotMinutes,
  dayHours,
  hasBusinessHours,
  blockSegments,
  onSelectAppointment,
  onMoveAppointment,
}: {
  memberOperationName: string
  onSelectSlot?: (startTime: string) => void
  selectedStartTime: string | null
  selectedDurationMinutes: number | null
  nowMin: number | null
  appointments: Appointment[]
  customersById: Record<string, Customer>
  servicesById: Record<string, CatalogServiceItem>
  date: string
  timezone: string
  slotMinutes: SlotMinutes
  dayHours: readonly HoursRange[]
  hasBusinessHours: boolean
  blockSegments: readonly BlockSegment[]
  onSelectAppointment?: (appointment: Appointment) => void
  onMoveAppointment?: (appointment: Appointment, startMin: number) => void
}) {
  const slotTickTops: number[] = []
  if (slotMinutes < 60) {
    for (let m = slotMinutes; m < TOTAL_MINUTES; m += slotMinutes) {
      if (m % 60 !== 0) slotTickTops.push(m * MINUTE_PX)
    }
  }

  const offHoursBands = computeOffHoursBands(dayHours, hasBusinessHours)
  const closedAllDay = hasBusinessHours && dayHours.length === 0

  const { placed, lanes } = useMemo(() => {
    const placedCards = appointments
      .map((a) => ({
        a,
        startMin: minutesFromGridStart(a.startAt, date, timezone),
        endMin: minutesFromGridStart(a.endAt, date, timezone),
      }))
      .filter((p) => p.startMin >= 0 && p.endMin > p.startMin)
    const laneMap = computeSlotLanes(
      placedCards.map((p) => ({ id: p.a.id, startMin: p.startMin, endMin: p.endMin })),
    )
    return { placed: placedCards, lanes: laneMap }
  }, [appointments, date, timezone])

  const gridStartMin = GRID_START_HOUR * 60
  const gridEndMin = GRID_END_HOUR * 60
  const visibleBlocks = blockSegments
    .map((b) => {
      const startMin = Math.max(gridStartMin, b.startMin)
      const endMin = Math.min(gridEndMin, b.endMin)
      if (endMin <= startMin) return null
      return {
        blockId: b.blockId,
        reason: b.reason,
        top: (startMin - gridStartMin) * MINUTE_PX,
        height: (endMin - startMin) * MINUTE_PX,
      }
    })
    .filter(
      (b): b is { blockId: string; reason: string; top: number; height: number } => b !== null,
    )

  const bookable = (startMin: number) =>
    (nowMin === null || startMin >= nowMin) &&
    isBookableSlot({ startMin, slotMinutes, dayHours, hasBusinessHours, blockSegments })

  return (
    <div
      className="border-border relative border-r last:border-r-0"
      style={{ height: TOTAL_HEIGHT_PX }}
    >
      {onSelectSlot ? (
        <AgendaSlotLayer
          grid={GRID_WINDOW}
          memberOperationName={memberOperationName}
          slotMinutes={slotMinutes}
          bookable={bookable}
          onSelectSlot={onSelectSlot}
          selectedStartTime={selectedStartTime}
          selectedDurationMinutes={selectedDurationMinutes}
        />
      ) : null}
      <NowLine nowMin={nowMin} />
      {offHoursBands.map((b, i) => (
        <div
          key={`off-${i}`}
          className="bg-muted/60 dark:bg-muted/40 pointer-events-none absolute right-0 left-0"
          style={{ top: b.top, height: b.height }}
        />
      ))}

      {slotTickTops.map((top) => (
        <div
          key={`slot-${top}`}
          className="border-border/20 pointer-events-none absolute right-0 left-0 border-t"
          style={{ top }}
        />
      ))}

      {Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }).map((_, i) => (
        <div
          key={`hour-${i}`}
          className="border-border/50 pointer-events-none absolute right-0 left-0 border-t"
          style={{ top: i * 60 * MINUTE_PX }}
        />
      ))}

      {closedAllDay ? (
        <div className="text-muted-foreground pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium tracking-wide uppercase">
          Fechado
        </div>
      ) : null}

      {visibleBlocks.map((b) => (
        <div
          key={`block-${b.blockId}`}
          className="bg-muted-foreground/15 border-muted-foreground/30 text-muted-foreground absolute right-0 left-0 overflow-hidden border-y px-2 text-xs font-medium tracking-wide uppercase"
          style={{
            top: b.top,
            height: b.height,
            backgroundImage:
              'repeating-linear-gradient(135deg, transparent 0 6px, rgba(0,0,0,0.04) 6px 12px)',
          }}
          title={b.reason}
        >
          <span className="block truncate pt-0.5">{b.reason}</span>
        </div>
      ))}

      {placed.map(({ a, startMin, endMin }) => {
        const { lane, lanes: laneCount } = lanes.get(a.id) ?? { lane: 0, lanes: 1 }
        const widthPct = 100 / laneCount
        const positioning =
          laneCount > 1
            ? {
                left: `calc(0.25rem + ${lane * widthPct}% )`,
                width: `calc(${widthPct}% - 0.5rem)`,
              }
            : { left: '0.25rem', right: '0.25rem' }
        const customer = customersById[a.customerId]
        const service = servicesById[a.serviceId]
        const title = `${formatHHmm(a.startAt, timezone)}–${formatHHmm(a.endAt, timezone)} · ${customer?.name ?? 'Cliente'} · ${service?.name ?? 'Serviço'}`
        const absStart = startMin + gridStartMin
        const absEnd = endMin + gridStartMin
        return (
          <AgendaAppointmentCard
            key={a.id}
            startMin={absStart}
            endMin={absEnd}
            grid={GRID_WINDOW}
            slotMinutes={slotMinutes}
            positioning={positioning}
            className={STATUS_STYLES[a.status]}
            title={title}
            onOpen={onSelectAppointment ? () => onSelectAppointment(a) : undefined}
            drag={
              onMoveAppointment && isDraggableAppointment(a, absStart, nowMin)
                ? {
                    canDrop: (target) =>
                      canDropAppointment({
                        startMin: target,
                        durationMinutes: absEnd - absStart,
                        nowMin,
                        window: { startMin: gridStartMin, endMin: gridEndMin },
                        dayHours,
                        hasBusinessHours,
                        blockSegments,
                        others: placed
                          .filter((o) => o.a.id !== a.id && o.a.status === 'scheduled')
                          .map((o) => ({
                            startMin: o.startMin + gridStartMin,
                            endMin: o.endMin + gridStartMin,
                          })),
                      }),
                    onDrop: (target) => onMoveAppointment(a, target),
                  }
                : null
            }
          >
            <p className="truncate font-medium">
              {formatHHmm(a.startAt, timezone)} {customer?.name ?? 'Cliente'}
            </p>
            <p className="text-muted-foreground truncate">{service?.name ?? 'Serviço'}</p>
          </AgendaAppointmentCard>
        )
      })}
    </div>
  )
}
