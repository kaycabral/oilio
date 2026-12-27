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
  occupiedInterval,
  toOrgTime,
} from '@/domain'
import { type AgendaRules, agendaRules } from '@/features/agenda/core/agenda-rules'
import { isDraggableAppointment } from '@/features/agenda/core/appointment-drag'
import { overrunConflictIds } from '@/features/agenda/core/appointment-overrun'
import { computeSlotLanes } from '@/features/agenda/core/slot-lanes'
import { useEffect, useMemo, useRef } from 'react'
import { cardStyle } from './agenda-card-style'
import { COLUMN_ATTR } from './agenda-columns'
import { AgendaAppointmentCard } from './AgendaAppointmentCard'
import { AgendaBlockOverlay } from './AgendaBlockOverlay'
import { minutesNowInTz, NowLine, nowScrollTop, useNowMinutes, useNowScroll } from './AgendaNowLine'
import { AgendaSlotLayer } from './AgendaSlotLayer'

const GRID_START_HOUR = 6
const GRID_END_HOUR = 22
const TOTAL_MINUTES = (GRID_END_HOUR - GRID_START_HOUR) * 60
const MINUTE_PX = 16 / 15
const TOTAL_HEIGHT_PX = TOTAL_MINUTES * MINUTE_PX
const GRID_WINDOW = { startHour: GRID_START_HOUR, endHour: GRID_END_HOUR, minutePx: MINUTE_PX }
const COLUMN_MIN_WIDTH = 'clamp(8.5rem, 40vw, 10rem)'

export type AgendaSlot = { memberOperationId: string; startTime: string; endTime?: string }
export type AgendaRange = { memberOperationId: string; startTime: string; endTime: string }
export type AgendaBlockPick = AgendaRange & { blockId: string; reason: string }

function minutesFromGridStart(iso: string, dayISO: string, tz: string): number {
  const { dateISO, hour, minute } = toOrgTime(iso, tz)
  if (dateISO !== dayISO) return -1
  return hour * 60 + minute - GRID_START_HOUR * 60
}

function formatTimeLabel(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

const OVERRUN_LABEL = 'Atrasado: conflita com o próximo'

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
  onBlockRange,
  onSelectBlock,
  onMoveAppointment,
  selectedSlot = null,
  selectedDurationMinutes = null,
  scrollToNowKey = 0,
  toChargeIds,
  highlightToCharge = false,
  onNowAlignedChange,
  allowPast = false,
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
  onBlockRange?: (range: AgendaRange) => Promise<boolean>
  onSelectBlock?: (block: AgendaBlockPick) => void
  onMoveAppointment?: (
    appointment: Appointment,
    memberOperationId: string,
    startMin: number,
  ) => void
  selectedSlot?: AgendaSlot | null
  selectedDurationMinutes?: number | null
  scrollToNowKey?: number
  toChargeIds?: ReadonlySet<string>
  highlightToCharge?: boolean
  onNowAlignedChange?: (inView: boolean) => void
  allowPast?: boolean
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
    el.scrollTop = nowScrollTop(anchorMin, GRID_WINDOW)
  }, [date, timezone, dayHours])
  useNowScroll({ scrollRef, nowMin, grid: GRID_WINDOW, scrollToNowKey, onNowAlignedChange })

  const apptsByMemberOperation = useMemo(() => {
    const map = new Map<string, Appointment[]>()
    for (const a of appointments) {
      const arr = map.get(a.memberOperationId) ?? []
      arr.push(a)
      map.set(a.memberOperationId, arr)
    }
    return map
  }, [appointments])

  const rules = useMemo(
    () =>
      agendaRules({
        appointments: appointments.map((a) => ({
          id: a.id,
          memberOperationId: a.memberOperationId,
          status: a.status,
          startMin: minutesFromGridStart(a.startAt, date, timezone) + GRID_START_HOUR * 60,
          endMin:
            minutesFromGridStart(occupiedInterval(a).endAt, date, timezone) + GRID_START_HOUR * 60,
        })),
        memberOperations,
        blockSegments,
        nowMin,
        allowPast,
        slotMinutes,
        dayHours,
        hasBusinessHours,
        window: { startMin: GRID_START_HOUR * 60, endMin: GRID_END_HOUR * 60 },
      }),
    [
      appointments,
      memberOperations,
      blockSegments,
      nowMin,
      allowPast,
      slotMinutes,
      dayHours,
      hasBusinessHours,
      date,
      timezone,
    ],
  )
  const nameOf = (id: string) => memberOperations.find((p) => p.id === id)?.name ?? ''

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
      className="border-border bg-background max-h-[calc(100dvh-13.5rem)] overflow-auto overscroll-x-contain rounded-md border md:max-h-[calc(100dvh-15.5rem)]"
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
            memberOperationId={p.id}
            memberOperationName={p.name}
            rules={rules}
            nameOf={nameOf}
            onSelectSlot={
              onSelectSlot
                ? (memberOperationId, startTime, endTime) =>
                    onSelectSlot({ memberOperationId, startTime, endTime: endTime || undefined })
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
            styleOf={(a) => cardStyle(a, toChargeIds, highlightToCharge)}
            allowPast={allowPast}
            onBlockRange={
              onBlockRange
                ? (memberOperationId, startTime, endTime) =>
                    onBlockRange({ memberOperationId, startTime, endTime })
                : undefined
            }
            onSelectBlock={onSelectBlock}
          />
        ))}
      </div>
    </div>
  )
}

function MemberOperationColumn({
  memberOperationId,
  memberOperationName,
  rules,
  nameOf,
  onSelectSlot,
  selectedStartTime,
  selectedDurationMinutes,
  allowPast,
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
  styleOf,
  onBlockRange,
  onSelectBlock,
}: {
  memberOperationId: string
  memberOperationName: string
  rules: AgendaRules
  nameOf: (memberOperationId: string) => string
  onSelectSlot?: (memberOperationId: string, startTime: string, endTime: string) => void
  selectedStartTime: string | null
  selectedDurationMinutes: number | null
  allowPast: boolean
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
  onMoveAppointment?: (
    appointment: Appointment,
    memberOperationId: string,
    startMin: number,
  ) => void
  styleOf: (appointment: Appointment) => string
  onBlockRange?: (memberOperationId: string, startTime: string, endTime: string) => Promise<boolean>
  onSelectBlock?: (block: AgendaBlockPick) => void
}) {
  const slotTickTops: number[] = []
  if (slotMinutes < 60) {
    for (let m = slotMinutes; m < TOTAL_MINUTES; m += slotMinutes) {
      if (m % 60 !== 0) slotTickTops.push(m * MINUTE_PX)
    }
  }

  const offHoursBands = computeOffHoursBands(dayHours, hasBusinessHours)
  const closedAllDay = hasBusinessHours && dayHours.length === 0

  const { placed, lanes, overruns } = useMemo(() => {
    const placedCards = appointments
      .map((a) => ({
        a,
        startMin: minutesFromGridStart(a.startAt, date, timezone),
        endMin: minutesFromGridStart(occupiedInterval(a).endAt, date, timezone),
      }))
      .filter((p) => p.startMin >= 0 && p.endMin > p.startMin)
    const laneMap = computeSlotLanes(
      placedCards.map((p) => ({ id: p.a.id, startMin: p.startMin, endMin: p.endMin })),
    )
    return { placed: placedCards, lanes: laneMap, overruns: overrunConflictIds(appointments) }
  }, [appointments, date, timezone])

  const gridStartMin = GRID_START_HOUR * 60
  const gridEndMin = GRID_END_HOUR * 60
  const visibleBlocks = blockSegments
    .map((b) => {
      const startMin = Math.max(gridStartMin, b.startMin)
      const endMin = Math.min(gridEndMin, b.endMin)
      if (endMin <= startMin) return null
      return {
        segment: b,
        top: (startMin - gridStartMin) * MINUTE_PX,
        height: (endMin - startMin) * MINUTE_PX,
      }
    })
    .filter((b) => b !== null)

  return (
    <div
      {...{ [COLUMN_ATTR]: memberOperationId }}
      className="border-border relative border-r last:border-r-0"
      style={{ height: TOTAL_HEIGHT_PX }}
    >
      {onSelectSlot ? (
        <AgendaSlotLayer
          grid={GRID_WINDOW}
          memberOperationId={memberOperationId}
          memberOperationName={memberOperationName}
          slotMinutes={slotMinutes}
          bookableAt={rules.bookableAt}
          onSelectSlot={onSelectSlot}
          onBlockRange={onBlockRange}
          selectedStartTime={selectedStartTime}
          selectedDurationMinutes={selectedDurationMinutes}
        />
      ) : null}
      <NowLine nowMin={nowMin} grid={GRID_WINDOW} />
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

      {visibleBlocks.map(({ segment, top, height }) => (
        <AgendaBlockOverlay
          key={`block-${segment.blockId}`}
          reason={segment.reason}
          top={top}
          height={height}
          onSelect={
            onSelectBlock && segment.kind === 'one_off' && segment.memberOperationId !== null
              ? () =>
                  onSelectBlock({
                    blockId: segment.blockId,
                    memberOperationId,
                    reason: segment.reason,
                    startTime: minutesToHHmm(segment.startMin),
                    endTime: minutesToHHmm(segment.endMin),
                  })
              : undefined
          }
        />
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
        const overrun = overruns.has(a.id)
        const title = `${formatHHmm(a.startAt, timezone)}–${formatHHmm(occupiedInterval(a).endAt, timezone)} · ${customer?.name ?? 'Cliente'} · ${service?.name ?? 'Serviço'}${overrun ? ` · ${OVERRUN_LABEL}` : ''}`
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
            className={styleOf(a)}
            title={title}
            onOpen={onSelectAppointment ? () => onSelectAppointment(a) : undefined}
            drag={
              onMoveAppointment && isDraggableAppointment(a, absStart, allowPast ? null : nowMin)
                ? {
                    memberOperationId,
                    canDrop: (memberId, target) =>
                      rules.canDropAt(
                        { id: a.id, durationMinutes: absEnd - absStart },
                        memberId,
                        target,
                      ),
                    onDrop: (memberId, target) => onMoveAppointment(a, memberId, target),
                    serves: (memberId) =>
                      memberId === memberOperationId || rules.serves(memberId, a.serviceId),
                    nameOf,
                  }
                : null
            }
          >
            <p className="truncate font-medium">
              {formatHHmm(a.startAt, timezone)} {customer?.name ?? 'Cliente'}
            </p>
            <p className="text-muted-foreground truncate">{service?.name ?? 'Serviço'}</p>
            {overrun ? (
              <p className="text-destructive truncate font-medium">⚠ {OVERRUN_LABEL}</p>
            ) : null}
          </AgendaAppointmentCard>
        )
      })}
    </div>
  )
}
