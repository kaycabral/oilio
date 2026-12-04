'use client'

import { minutesToHHmm } from '@/domain'
import { dragTargetMin } from '@/features/agenda/core/appointment-drag'
import type { GridWindow } from '@/features/agenda/core/grid-slot'
import { cn } from '@cbrl/design'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { columnAtPoint } from './agenda-columns'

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

type Target = { min: number; memberOperationId: string; dx: number; refused?: boolean }

export type AppointmentDrag = {
  memberOperationId: string
  canDrop: (memberOperationId: string, startMin: number) => boolean
  onDrop: (memberOperationId: string, startMin: number) => void
  serves: (memberOperationId: string) => boolean
  nameOf: (memberOperationId: string) => string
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
  const [target, setTarget] = useState<Target | null>(null)
  const targetRef = useRef<Target | null>(null)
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

  const show = (next: Target | null) => {
    targetRef.current = next
    setTarget(next)
  }

  const reset = () => {
    if (press.current?.timer) window.clearTimeout(press.current.timer)
    press.current = null
    show(null)
  }

  const activate = () => {
    const p = press.current
    if (!p || !drag) return
    p.active = true
    p.timer = null
    if (cardRef.current?.hasPointerCapture?.(p.pointerId) === false) {
      cardRef.current.setPointerCapture(p.pointerId)
    }
    show({ min: startMin, memberOperationId: drag.memberOperationId, dx: 0 })
    if (p.touch && typeof navigator.vibrate === 'function') navigator.vibrate(10)
  }

  const follow = (clientX: number, clientY: number, p: Press, d: AppointmentDrag) => {
    const min = dragTargetMin({
      originMin: startMin,
      deltaPx: clientY - p.y,
      slotMinutes,
      minutePx: grid.minutePx,
    })
    const column = cardRef.current ? columnAtPoint(cardRef.current, clientX) : null
    const memberOperationId = column?.id ?? targetRef.current?.memberOperationId
    if (!memberOperationId) return
    const dx = column?.dx ?? targetRef.current?.dx ?? 0
    const current = targetRef.current
    if (current && current.min === min && current.memberOperationId === memberOperationId) return
    if (!d.serves(memberOperationId)) {
      show({ min, memberOperationId, dx, refused: true })
      return
    }
    const home = min === startMin && memberOperationId === d.memberOperationId
    if (home || d.canDrop(memberOperationId, min)) show({ min, memberOperationId, dx })
  }

  const gridStartMin = grid.startHour * 60
  const shownMin = target?.min ?? startMin
  const duration = endMin - startMin
  const box = (min: number) => ({
    top: (min - gridStartMin) * grid.minutePx,
    height: duration * grid.minutePx,
    ...positioning,
  })
  const dragging = target !== null
  const refused = target?.refused === true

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
          suppressClick.current = false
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
          follow(event.clientX, event.clientY, p, drag)
        }}
        onPointerUp={() => {
          const p = press.current
          const landed = targetRef.current
          reset()
          if (!p?.active || !drag) return
          suppressClick.current = true
          if (!landed || landed.refused) return
          if (landed.min !== startMin || landed.memberOperationId !== drag.memberOperationId) {
            drag.onDrop(landed.memberOperationId, landed.min)
          }
        }}
        onPointerCancel={reset}
        className={cn(
          'focus-visible:ring-ring absolute scroll-mt-12 scroll-ml-16 overflow-hidden rounded border px-2 py-1 text-left text-xs focus:outline-none focus-visible:ring-2',
          drag
            ? 'cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]'
            : 'cursor-pointer',
          dragging
            ? 'z-20 shadow-lg ring-2 transition-[top,transform] duration-75'
            : 'transition hover:brightness-95',
          className,
          dragging &&
            (refused
              ? 'ring-destructive cursor-not-allowed opacity-80'
              : 'ring-interactive cursor-grabbing'),
        )}
        style={{
          ...box(shownMin),
          transform: target?.dx ? `translateX(${target.dx}px)` : undefined,
        }}
        title={title}
        aria-roledescription={drag ? 'agendamento arrastável' : undefined}
      >
        {target && drag ? (
          <DragBadge refused={refused} label={dragLabel(target, drag, duration)} />
        ) : null}
        {children}
      </button>
    </>
  )
}

function DragBadge({ refused, label }: { refused: boolean; label: string }) {
  return (
    <span
      className={cn(
        'float-right ml-1 max-w-full truncate rounded px-1 text-xs leading-4 font-medium tabular-nums',
        refused
          ? 'bg-destructive text-destructive-foreground'
          : 'bg-interactive text-interactive-foreground',
      )}
    >
      {label}
    </span>
  )
}

function dragLabel(target: Target, drag: AppointmentDrag, duration: number): string {
  const name = drag.nameOf(target.memberOperationId)
  if (target.refused) return `${name} não faz este serviço`
  const range = `${minutesToHHmm(target.min)}–${minutesToHHmm(target.min + duration)}`
  return target.memberOperationId === drag.memberOperationId ? range : `${range} · ${name}`
}
