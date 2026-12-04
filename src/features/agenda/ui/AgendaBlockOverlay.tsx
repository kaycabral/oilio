'use client'

import { blockLabel } from '@/features/agenda/core/quick-block'
import { cn } from '@cbrl/design'

const HATCH = 'repeating-linear-gradient(135deg, transparent 0 6px, rgba(0,0,0,0.04) 6px 12px)'

/** @remarks A blocked stretch of the grid; when it is a one-off block of this professional it opens its actions on tap. */
export function AgendaBlockOverlay({
  reason,
  top,
  height,
  onSelect,
}: {
  reason: string
  top: number
  height: number
  onSelect?: () => void
}) {
  const label = blockLabel(reason)
  const className = cn(
    'bg-muted-foreground/15 border-muted-foreground/30 text-muted-foreground absolute right-0 left-0 overflow-hidden border-y px-2 text-left text-xs font-medium tracking-wide uppercase',
    onSelect &&
      'hover:bg-muted-foreground/25 focus-visible:ring-ring z-[2] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset',
  )
  const style = { top, height, backgroundImage: HATCH }
  const content = <span className="block truncate pt-0.5">{label}</span>
  if (!onSelect) {
    return (
      <div className={className} style={style} title={label}>
        {content}
      </div>
    )
  }
  return (
    <button
      type="button"
      className={className}
      style={style}
      title={label}
      aria-label={`Bloqueio: ${label}`}
      onClick={onSelect}
    >
      {content}
    </button>
  )
}
