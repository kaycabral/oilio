'use client'

import { minutesToHHmm, toOrgTime } from '@/domain'
import type { GridWindow } from '@/features/agenda/core/grid-slot'
import { type RefObject, useEffect, useRef, useState } from 'react'

const NOW_ALIGN_TOLERANCE_PX = 8

export function minutesNowInTz(tz: string): number {
  const { hour, minute } = toOrgTime(new Date().toISOString(), tz)
  return hour * 60 + minute
}

/** @remarks Where the grid scrolls to put the current time in view, with half an hour of context above it. */
export function nowScrollTop(nowMin: number, grid: GridWindow): number {
  return Math.max(0, (nowMin - grid.startHour * 60 - 30) * grid.minutePx)
}

export function NowLine({ nowMin, grid }: { nowMin: number | null; grid: GridWindow }) {
  if (nowMin === null || nowMin < grid.startHour * 60 || nowMin >= grid.endHour * 60) return null
  return (
    <div
      role="separator"
      aria-label={`Agora, ${minutesToHHmm(nowMin)}`}
      className="bg-destructive before:bg-destructive pointer-events-none absolute right-0 left-0 z-[2] h-0.5 before:absolute before:top-1/2 before:-left-1 before:size-2 before:-translate-y-1/2 before:rounded-full"
      style={{ top: (nowMin - grid.startHour * 60) * grid.minutePx - 1 }}
    />
  )
}

export function useNowMinutes(timezone: string | null): number | null {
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

/** @remarks Scrolls back to the current time whenever `scrollToNowKey` changes and reports whether the grid still sits aligned on it (a few pixels off already counts as away). */
export function useNowScroll(args: {
  scrollRef: RefObject<HTMLDivElement | null>
  nowMin: number | null
  grid: GridWindow
  scrollToNowKey: number
  onNowAlignedChange?: (aligned: boolean) => void
}) {
  const { scrollRef, nowMin, grid, scrollToNowKey, onNowAlignedChange } = args
  const handledScrollKey = useRef(scrollToNowKey)
  useEffect(() => {
    const el = scrollRef.current
    if (!el || handledScrollKey.current === scrollToNowKey || nowMin === null) return
    handledScrollKey.current = scrollToNowKey
    el.scrollTo({ top: nowScrollTop(nowMin, grid), behavior: 'smooth' })
  }, [scrollRef, scrollToNowKey, nowMin, grid])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !onNowAlignedChange) return
    const report = () => {
      if (nowMin === null) {
        onNowAlignedChange(false)
        return
      }
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
      const anchor = Math.min(maxScroll, nowScrollTop(nowMin, grid))
      onNowAlignedChange(Math.abs(el.scrollTop - anchor) <= NOW_ALIGN_TOLERANCE_PX)
    }
    report()
    el.addEventListener('scroll', report, { passive: true })
    return () => el.removeEventListener('scroll', report)
  }, [scrollRef, nowMin, grid, onNowAlignedChange])
}
