'use client'

import { hhmmToMinutes, minutesToHHmm } from '@/domain'
import { type GridWindow, previewMinutes, slotAtOffset } from '@/features/agenda/core/grid-slot'
import { cn } from '@cbrl/design'
import { useEffect, useRef, useState } from 'react'
import { columnAtPoint } from './agenda-columns'

const LONG_PRESS_MS = 400
const CLICK_OPEN_DELAY_MS = 300
const TOUCH_OPEN_DELAY_MS = 450
const MOVE_TOLERANCE_PX = 8
const TOUCH_LIFT_PX = 24

type Press = { x: number; y: number; timer: number; active: boolean }
type Pressed = { min: number; memberOperationId: string; dx: number }

export function AgendaSlotLayer({
  grid,
  memberOperationId,
  memberOperationName,
  slotMinutes,
  bookableAt,
  onSelectSlot,
  nameOf,
  selectedStartTime,
  selectedDurationMinutes,
}: {
  grid: GridWindow
  memberOperationId: string
  memberOperationName: string
  slotMinutes: number
  bookableAt: (memberOperationId: string, startMin: number) => boolean
  onSelectSlot: (memberOperationId: string, startTime: string) => void
  nameOf: (memberOperationId: string) => string
  selectedStartTime: string | null
  selectedDurationMinutes: number | null
}) {
  const [hoverMin, setHoverMin] = useState<number | null>(null)
  const [pressed, setPressed] = useState<Pressed | null>(null)
  const pressedRef = useRef<Pressed | null>(null)
  const press = useRef<Press | null>(null)
  const lastPointer = useRef<string>('mouse')
  const openTimer = useRef<number | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const el = buttonRef.current
    const holdScroll = (event: TouchEvent) => {
      if (press.current?.active) event.preventDefault()
    }
    el?.addEventListener('touchmove', holdScroll, { passive: false })
    return () => {
      el?.removeEventListener('touchmove', holdScroll)
      if (press.current) window.clearTimeout(press.current.timer)
      if (openTimer.current) window.clearTimeout(openTimer.current)
    }
  }, [])
  useEffect(() => {
    if (selectedStartTime === null) showPressed(null)
  }, [selectedStartTime])

  function showPressed(next: Pressed | null) {
    pressedRef.current = next
    setPressed(next)
  }

  const bookable = (min: number) => bookableAt(memberOperationId, min)
  const slotAt = (clientY: number, target: Element) =>
    slotAtOffset(clientY - target.getBoundingClientRect().top, slotMinutes, grid)
  const here = (min: number): Pressed => ({ min, memberOperationId, dx: 0 })

  const endPress = () => {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }

  const openAfter = (target: Pressed, delayMs: number) => {
    openTimer.current = window.setTimeout(() => {
      onSelectSlot(target.memberOperationId, minutesToHHmm(target.min))
      if (target.memberOperationId !== memberOperationId) showPressed(null)
    }, delayMs)
  }

  const follow = (clientX: number, clientY: number, target: Element) => {
    const min = slotAt(clientY - TOUCH_LIFT_PX, target)
    const column = columnAtPoint(target, clientX)
    const current = pressedRef.current
    const id = column?.id ?? current?.memberOperationId ?? memberOperationId
    const dx = column?.dx ?? current?.dx ?? 0
    if (current && current.min === min && current.memberOperationId === id) return
    if (bookableAt(id, min)) showPressed({ min, memberOperationId: id, dx })
  }

  const selectedMin = selectedStartTime ? hhmmToMinutes(selectedStartTime) : null
  const ghostMin = selectedMin ?? pressed?.min ?? hoverMin
  const ghostDx = selectedMin === null ? (pressed?.dx ?? 0) : 0
  const solid = selectedMin !== null || pressed !== null
  const ghostDuration =
    selectedMin !== null && selectedDurationMinutes
      ? selectedDurationMinutes
      : previewMinutes(slotMinutes)
  const elsewhere =
    selectedMin === null && pressed && pressed.memberOperationId !== memberOperationId

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Novo agendamento com ${memberOperationName}`}
        className="focus-visible:ring-ring absolute inset-0 cursor-pointer touch-manipulation select-none [-webkit-touch-callout:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          lastPointer.current = event.pointerType
          if (event.pointerType === 'mouse') return
          endPress()
          const min = slotAt(event.clientY - TOUCH_LIFT_PX, event.currentTarget)
          if (!bookable(min)) return
          const timer = window.setTimeout(() => {
            if (!press.current) return
            press.current.active = true
            showPressed(here(min))
            if (typeof navigator.vibrate === 'function') navigator.vibrate(10)
          }, LONG_PRESS_MS)
          press.current = { x: event.clientX, y: event.clientY, timer, active: false }
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') {
            const min = slotAt(event.clientY, event.currentTarget)
            setHoverMin(bookable(min) ? min : null)
            return
          }
          const p = press.current
          if (!p) return
          if (p.active) {
            follow(event.clientX, event.clientY, event.currentTarget)
            return
          }
          if (Math.hypot(event.clientX - p.x, event.clientY - p.y) > MOVE_TOLERANCE_PX) endPress()
        }}
        onPointerUp={() => {
          const wasActive = press.current?.active === true
          endPress()
          const target = pressedRef.current
          if (wasActive && target) openAfter(target, TOUCH_OPEN_DELAY_MS)
        }}
        onPointerCancel={() => {
          const wasActive = press.current?.active === true
          endPress()
          if (wasActive) showPressed(null)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setHoverMin(null)
        }}
        onClick={(event) => {
          if (event.detail === 0) {
            onSelectSlot(memberOperationId, '')
            return
          }
          if (lastPointer.current !== 'mouse') return
          const min = slotAt(event.clientY, event.currentTarget)
          if (!bookable(min)) return
          showPressed(here(min))
          openAfter(here(min), CLICK_OPEN_DELAY_MS)
        }}
      />
      {ghostMin !== null ? (
        <div
          data-slot="agenda-slot-preview"
          aria-hidden="true"
          className={cn(
            'border-interactive text-interactive motion-safe:animate-in motion-safe:fade-in-0 pointer-events-none absolute right-1 left-1 z-[3] flex items-start rounded-md border px-2 pt-1 text-xs leading-none font-medium tabular-nums transition-[height,background-color,transform] duration-150',
            solid
              ? 'bg-interactive/20 motion-safe:zoom-in-95 border-solid shadow-sm'
              : 'bg-interactive/5 border-dashed',
          )}
          style={{
            top: (ghostMin - grid.startHour * 60) * grid.minutePx,
            height: ghostDuration * grid.minutePx,
            transform: ghostDx ? `translateX(${ghostDx}px)` : undefined,
          }}
        >
          <span className="truncate">
            {minutesToHHmm(ghostMin)}–{minutesToHHmm(ghostMin + ghostDuration)}
            {elsewhere ? ` · ${nameOf(pressed.memberOperationId)}` : null}
          </span>
        </div>
      ) : null}
    </>
  )
}
