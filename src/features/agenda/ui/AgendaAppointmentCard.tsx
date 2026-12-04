'use client'

import { minutesToHHmm } from '@/domain'
import { dragTargetMin } from '@/features/agenda/core/appointment-drag'
import type { GridWindow } from '@/features/agenda/core/grid-slot'
import { cn } from '@cbrl/design'
import { type ReactNode, useEffect, useRef, useState } from 'react'

const LONG_PRESS_MS = 400
const TOUCH_TOLERANCE_PX = 8
const MOUSE_DRAG_THRESHOLD_PX = 4

type Press = {
  x: number
  y: number
  pointerId: number
  touch: boolean
  timer: number | null
  active: boolean
}

export type AppointmentDrag = {
  canDrop: (startMin: number) => boolean
  onDrop: (startMin: number) => void
}

export function AgendaAppointmentCard({
  startMin,
  endMin,
  grid,
  slotMinutes,
  positioning,
  className,
  title,
  children,
  onOpen,
  drag,
}: {
  startMin: number
  endMin: number
  grid: GridWindow
  slotMinutes: number
  positioning: { left: string; right?: string; width?: string }
  className: string
  title: string
  children: ReactNode
  onOpen?: () => void
  drag: AppointmentDrag | null
}) {
  const [dragMin, setDragMin] = useState<number | null>(null)
  const dragRef = useRef<number | null>(null)
  const press = useRef<Press | null>(null)
  const suppressClick = useRef(false)
  const cardRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const el = cardRef.current
    const holdScroll = (event: TouchEvent) => {
      if (press.current?.active) event.preventDefault()
    }
    el?.addEventListener('touchmove', holdScroll, { passive: false })
    return () => {
      el?.removeEventListener('touchmove', holdScroll)
      if (press.current?.timer) window.clearTimeout(press.current.timer)
    }
  }, [])

  const showDrag = (min: number | null) => {
    dragRef.current = min
    setDragMin(min)
  }

  const reset = () => {
    if (press.current?.timer) window.clearTimeout(press.current.timer)
    press.current = null
    showDrag(null)
  }

  const activate = () => {
    const p = press.current
    if (!p) return
    p.active = true
    p.timer = null
    if (cardRef.current?.hasPointerCapture?.(p.pointerId) === false) {
      cardRef.current.setPointerCapture(p.pointerId)
    }
    showDrag(startMin)
    if (p.touch && typeof navigator.vibrate === 'function') navigator.vibrate(10)
  }

  const gridStartMin = grid.startHour * 60
  const shownMin = dragMin ?? startMin
  const duration = endMin - startMin
  const box = (min: number) => ({
    top: (min - gridStartMin) * grid.minutePx,
    height: duration * grid.minutePx,
    ...positioning,
  })
  const dragging = dragMin !== null

  if (!onOpen) {
    return (
      <div
        className={cn('absolute overflow-hidden rounded border px-2 py-1 text-xs', className)}
        style={box(startMin)}
        title={title}
      >
        {children}
      </div>
    )
  }

  return (
    <>
      {dragging ? (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute rounded border border-dashed opacity-40',
            className,
          )}
          style={box(startMin)}
        />
      ) : null}
      <button
        ref={cardRef}
        type="button"
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false
            return
          }
          onOpen()
        }}
        onContextMenu={(event) => {
          if (drag) event.preventDefault()
        }}
        onPointerDown={(event) => {
          if (!drag || event.button !== 0) return
          const touch = event.pointerType !== 'mouse'
          press.current = {
            x: event.clientX,
            y: event.clientY,
            pointerId: event.pointerId,
            touch,
            timer: touch ? window.setTimeout(activate, LONG_PRESS_MS) : null,
            active: false,
          }
        }}
        onPointerMove={(event) => {
          const p = press.current
          if (!p || !drag) return
          if (!p.active) {
            const moved = Math.hypot(event.clientX - p.x, event.clientY - p.y)
            if (p.touch && moved > TOUCH_TOLERANCE_PX) reset()
            if (!p.touch && moved > MOUSE_DRAG_THRESHOLD_PX) activate()
            if (!press.current?.active) return
          }
          const target = dragTargetMin({
            originMin: startMin,
            deltaPx: event.clientY - p.y,
            slotMinutes,
            minutePx: grid.minutePx,
          })
          if (target !== dragRef.current && (target === startMin || drag.canDrop(target))) {
            showDrag(target)
          }
        }}
        onPointerUp={() => {
          const p = press.current
          const target = dragRef.current
          reset()
          if (!p?.active) return
          suppressClick.current = true
          if (target !== null && target !== startMin) drag?.onDrop(target)
        }}
        onPointerCancel={reset}
        className={cn(
          'focus-visible:ring-ring absolute scroll-mt-12 scroll-ml-16 overflow-hidden rounded border px-2 py-1 text-left text-xs focus:outline-none focus-visible:ring-2',
          drag
            ? 'cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]'
            : 'cursor-pointer',
          dragging
            ? 'ring-interactive z-20 cursor-grabbing shadow-lg ring-2 transition-[top] duration-75'
            : 'transition hover:brightness-95',
          className,
        )}
        style={box(shownMin)}
        title={title}
        aria-roledescription={drag ? 'agendamento arrastável' : undefined}
      >
        {dragging ? (
          <span className="bg-interactive text-interactive-foreground float-right ml-1 rounded px-1 text-xs leading-4 font-medium tabular-nums">
            {minutesToHHmm(shownMin)}–{minutesToHHmm(shownMin + duration)}
          </span>
        ) : null}
        {children}
      </button>
    </>
  )
}
