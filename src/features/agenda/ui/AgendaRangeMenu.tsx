'use client'

import { Button } from '@cbrl/design'
import { CalendarPlus, Lock } from 'lucide-react'
import { useEffect, useRef } from 'react'

/** @remarks Floats under a just-released selection on the grid: book it or block it in one tap. Escape or a press elsewhere dismisses it. */
export function AgendaRangeMenu({
  top,
  pending,
  onBook,
  onBlock,
  onDismiss,
}: {
  top: number
  pending: boolean
  onBook: () => void
  onBlock: () => void
  onDismiss: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss()
    }
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) return
      onDismiss()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer, true)
    }
  }, [onDismiss])

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="O que fazer com este horário"
      data-slot="agenda-range-menu"
      className="bg-popover text-popover-foreground motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 absolute right-1 left-1 z-[6] flex flex-col gap-1 rounded-md border p-1 shadow-md"
      style={{ top }}
    >
      <Button role="menuitem" size="sm" onClick={onBook} disabled={pending}>
        <CalendarPlus />
        Agendar
      </Button>
      <Button
        role="menuitem"
        size="sm"
        variant="outline"
        onClick={onBlock}
        pending={pending}
        pendingLabel="Bloqueando…"
      >
        <Lock />
        Bloquear
      </Button>
    </div>
  )
}
