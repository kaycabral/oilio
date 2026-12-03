'use client'

import { hhmmToMinutes, minutesToHHmm } from '@/domain'
import { type GridWindow, previewMinutes, slotAtOffset } from '@/features/agenda/core/grid-slot'
import { cn } from '@cbrl/design'
import { useEffect, useRef, useState } from 'react'

const LONG_PRESS_MS = 400
const PREVIEW_BEFORE_OPEN_MS = 300
const MOVE_TOLERANCE_PX = 8

type Press = { x: number; y: number; timer: number }

export function AgendaSlotLayer({
  grid,
  memberOperationName,
  slotMinutes,
  bookable,
  onSelectSlot,
  selectedStartTime,
  selectedDurationMinutes,
}: {
  grid: GridWindow
  memberOperationName: string
  slotMinutes: number
  bookable: (startMin: number) => boolean
  onSelectSlot: (startTime: string) => void
  selectedStartTime: string | null
  selectedDurationMinutes: number | null
}) {
  const [hoverMin, setHoverMin] = useState<number | null>(null)
  const [pressedMin, setPressedMin] = useState<number | null>(null)
  const press = useRef<Press | null>(null)
  const lastPointer = useRef<string>('mouse')
  const openTimer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (press.current) window.clearTimeout(press.current.timer)
      if (openTimer.current) window.clearTimeout(openTimer.current)
    },
    [],
  )
  useEffect(() => {
    if (selectedStartTime === null) setPressedMin(null)
  }, [selectedStartTime])

  const slotAt = (clientY: number, target: Element) =>
    slotAtOffset(clientY - target.getBoundingClientRect().top, slotMinutes, grid)

  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }

  const commit = (min: number) => {
    setPressedMin(min)
    if (typeof navigator.vibrate === 'function') navigator.vibrate(10)
    openTimer.current = window.setTimeout(
      () => onSelectSlot(minutesToHHmm(min)),
      PREVIEW_BEFORE_OPEN_MS,
    )
  }

  const selectedMin = selectedStartTime ? hhmmToMinutes(selectedStartTime) : null
  const ghostMin = selectedMin ?? pressedMin ?? hoverMin
  const solid = selectedMin !== null || pressedMin !== null
  const ghostDuration =
    selectedMin !== null && selectedDurationMinutes
      ? selectedDurationMinutes
      : previewMinutes(slotMinutes)

  return (
    <>
      <button
        type="button"
        aria-label={`Novo agendamento com ${memberOperationName}`}
        className="focus-visible:ring-ring absolute inset-0 cursor-pointer touch-manipulation select-none [-webkit-touch-callout:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          lastPointer.current = event.pointerType
          if (event.pointerType === 'mouse') return
          cancelPress()
          const min = slotAt(event.clientY, event.currentTarget)
          if (!bookable(min)) return
          press.current = {
            x: event.clientX,
            y: event.clientY,
            timer: window.setTimeout(() => {
              press.current = null
              commit(min)
            }, LONG_PRESS_MS),
          }
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') {
            const min = slotAt(event.clientY, event.currentTarget)
            setHoverMin(bookable(min) ? min : null)
            return
          }
          const p = press.current
          if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > MOVE_TOLERANCE_PX) {
            cancelPress()
          }
        }}
        onPointerUp={cancelPress}
        onPointerCancel={cancelPress}
        onPointerLeave={() => {
          cancelPress()
          setHoverMin(null)
        }}
        onClick={(event) => {
          if (event.detail === 0) {
            onSelectSlot('')
            return
          }
          if (lastPointer.current !== 'mouse') return
          const min = slotAt(event.clientY, event.currentTarget)
          if (bookable(min)) commit(min)
        }}
      />
      {ghostMin !== null ? (
        <div
          data-slot="agenda-slot-preview"
          aria-hidden="true"
          className={cn(
            'border-interactive text-interactive motion-safe:animate-in motion-safe:fade-in-0 pointer-events-none absolute right-1 left-1 z-[3] flex items-start rounded-md border px-2 pt-1 text-xs leading-none font-medium tabular-nums transition-[height,background-color] duration-150',
            solid
              ? 'bg-interactive/20 motion-safe:zoom-in-95 border-solid shadow-sm'
              : 'bg-interactive/5 border-dashed',
          )}
          style={{
            top: (ghostMin - grid.startHour * 60) * grid.minutePx,
            height: ghostDuration * grid.minutePx,
          }}
        >
          {minutesToHHmm(ghostMin)}–{minutesToHHmm(ghostMin + ghostDuration)}
        </div>
      ) : null}
    </>
  )
}
