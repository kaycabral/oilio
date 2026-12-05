'use client'

import { hhmmToMinutes, minutesToHHmm } from '@/domain'
import {
  dragRange,
  extendRange,
  type GridWindow,
  previewMinutes,
  slotAtOffset,
} from '@/features/agenda/core/grid-slot'
import { cn } from '@cbrl/design'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AgendaRangeMenu } from './AgendaRangeMenu'

const HOLD_MS = 250
const MOVE_TOLERANCE_PX = 8
const TOUCH_LIFT_PX = 24

type Drag = { anchorMin: number; currentMin: number; moved: boolean }
type Range = { startMin: number; endMin: number }
type TouchHold = { x: number; y: number; timer: number; active: boolean; anchorMin: number }

export function AgendaSlotLayer({
  grid,
  memberOperationId,
  memberOperationName,
  slotMinutes,
  bookableAt,
  onSelectSlot,
  onBlockRange,
  selectedStartTime,
  selectedDurationMinutes,
}: {
  grid: GridWindow
  memberOperationId: string
  memberOperationName: string
  slotMinutes: number
  bookableAt: (memberOperationId: string, startMin: number) => boolean
  onSelectSlot: (memberOperationId: string, startTime: string, endTime: string) => void
  onBlockRange?: (memberOperationId: string, startTime: string, endTime: string) => Promise<boolean>
  selectedStartTime: string | null
  selectedDurationMinutes: number | null
}) {
  const [hoverMin, setHoverMin] = useState<number | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [chosen, setChosen] = useState<Range | null>(null)
  const [blocking, setBlocking] = useState(false)
  const dragRef = useRef<Drag | null>(null)
  const hold = useRef<TouchHold | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const el = buttonRef.current
    const holdScroll = (event: TouchEvent) => {
      if (hold.current?.active) event.preventDefault()
    }
    el?.addEventListener('touchmove', holdScroll, { passive: false })
    return () => {
      el?.removeEventListener('touchmove', holdScroll)
      if (hold.current) window.clearTimeout(hold.current.timer)
    }
  }, [])

  const bookable = (min: number) => bookableAt(memberOperationId, min)
  const slotAt = (clientY: number, target: Element) =>
    slotAtOffset(clientY - target.getBoundingClientRect().top, slotMinutes, grid)

  function showDrag(next: Drag | null) {
    dragRef.current = next
    setDrag(next)
  }

  function follow(targetMin: number) {
    const current = dragRef.current
    if (!current) return
    const reached = extendRange(current.anchorMin, targetMin, slotMinutes, bookable)
    if (reached === current.currentMin) return
    showDrag({ ...current, currentMin: reached, moved: true })
  }

  function commit() {
    const current = dragRef.current
    showDrag(null)
    if (!current) return
    const range = dragRange({ ...current, slotMinutes, bookable })
    if (onBlockRange) setChosen(range)
    else book(range)
  }

  function book(range: Range) {
    setChosen(null)
    onSelectSlot(memberOperationId, minutesToHHmm(range.startMin), minutesToHHmm(range.endMin))
  }

  async function block(range: Range) {
    if (!onBlockRange) return
    setBlocking(true)
    const done = await onBlockRange(
      memberOperationId,
      minutesToHHmm(range.startMin),
      minutesToHHmm(range.endMin),
    )
    setBlocking(false)
    if (done) setChosen(null)
  }

  const dismiss = useCallback(() => {
    if (!blocking) setChosen(null)
  }, [blocking])

  function endHold() {
    if (hold.current) window.clearTimeout(hold.current.timer)
    hold.current = null
  }

  const selectedMin = selectedStartTime ? hhmmToMinutes(selectedStartTime) : null
  const ghost = (() => {
    if (drag) return dragRange({ ...drag, slotMinutes, bookable })
    if (chosen) return chosen
    if (selectedMin !== null) {
      return {
        startMin: selectedMin,
        endMin: selectedMin + (selectedDurationMinutes ?? previewMinutes(slotMinutes)),
      }
    }
    if (hoverMin !== null) {
      return dragRange({
        anchorMin: hoverMin,
        currentMin: hoverMin,
        moved: false,
        slotMinutes,
        bookable,
      })
    }
    return null
  })()
  const solid = drag !== null || chosen !== null || selectedMin !== null
  const toPx = (min: number) => (min - grid.startHour * 60) * grid.minutePx

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Novo agendamento com ${memberOperationName}`}
        className="focus-visible:ring-ring absolute inset-0 cursor-pointer touch-manipulation select-none [-webkit-touch-callout:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          if (event.pointerType === 'mouse') {
            if (event.button !== 0) return
            const min = slotAt(event.clientY, event.currentTarget)
            if (!bookable(min)) return
            event.currentTarget.setPointerCapture?.(event.pointerId)
            showDrag({ anchorMin: min, currentMin: min, moved: false })
            return
          }
          endHold()
          const anchorMin = slotAt(event.clientY - TOUCH_LIFT_PX, event.currentTarget)
          if (!bookable(anchorMin)) return
          const timer = window.setTimeout(() => {
            if (!hold.current) return
            hold.current.active = true
            showDrag({ anchorMin, currentMin: anchorMin, moved: false })
            if (typeof navigator.vibrate === 'function') navigator.vibrate(10)
          }, HOLD_MS)
          hold.current = { x: event.clientX, y: event.clientY, timer, active: false, anchorMin }
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') {
            if (dragRef.current) {
              follow(slotAt(event.clientY, event.currentTarget))
              return
            }
            const min = slotAt(event.clientY, event.currentTarget)
            setHoverMin(bookable(min) ? min : null)
            return
          }
          const h = hold.current
          if (!h) return
          if (h.active) {
            follow(slotAt(event.clientY - TOUCH_LIFT_PX, event.currentTarget))
            return
          }
          if (Math.hypot(event.clientX - h.x, event.clientY - h.y) > MOVE_TOLERANCE_PX) endHold()
        }}
        onPointerUp={(event) => {
          if (event.pointerType !== 'mouse') {
            const wasActive = hold.current?.active === true
            endHold()
            if (!wasActive) return
          }
          commit()
        }}
        onPointerCancel={() => {
          endHold()
          showDrag(null)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setHoverMin(null)
        }}
        onClick={(event) => {
          if (event.detail === 0) onSelectSlot(memberOperationId, '', '')
        }}
      />
      {ghost ? (
        <div
          data-slot="agenda-slot-preview"
          aria-hidden="true"
          className={cn(
            'border-interactive text-interactive motion-safe:animate-in motion-safe:fade-in-0 pointer-events-none absolute right-1 left-1 z-[3] flex items-start rounded-md border px-2 pt-1 text-xs leading-none font-medium tabular-nums transition-[height,top,background-color] duration-100',
            solid ? 'bg-interactive/20 border-solid shadow-sm' : 'bg-interactive/5 border-dashed',
          )}
          style={{
            top: toPx(ghost.startMin),
            height: (ghost.endMin - ghost.startMin) * grid.minutePx,
          }}
        >
          <span className="truncate">
            {minutesToHHmm(ghost.startMin)}–{minutesToHHmm(ghost.endMin)}
          </span>
        </div>
      ) : null}
      {chosen ? (
        <AgendaRangeMenu
          top={toPx(chosen.endMin) + 4}
          pending={blocking}
          onBook={() => book(chosen)}
          onBlock={() => void block(chosen)}
          onDismiss={dismiss}
        />
      ) : null}
    </>
  )
}
