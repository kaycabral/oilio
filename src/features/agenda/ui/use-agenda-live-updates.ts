'use client'

import { getSupabaseBrowserClient } from '@cbrl/supabase/client'
import { REALTIME_SUBSCRIBE_STATES, type RealtimeChannel } from '@supabase/supabase-js'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

export const AGENDA_REFRESH_DEBOUNCE_MS = 400
export const AGENDA_POLL_MS = 60_000

/** @remarks `NEXT_PUBLIC_AGENDA_REALTIME=off` swaps the live channel for a 60s poll (Realtime quota escape hatch). */
export function agendaRealtimeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_AGENDA_REALTIME !== 'off'
}

export function agendaTopic(unitId: string): string {
  return `agenda:${unitId}`
}

/** @remarks
 * Keeps the agenda in sync across devices. While the page is visible it joins
 * the unit's private broadcast topic and re-reads the agenda on each "changed"
 * signal; hidden tabs disconnect (saving Realtime connections) and catch up
 * when shown again. Falls back to polling when Realtime is off or the channel
 * fails.
 */
export function useAgendaLiveUpdates(unitId: string | null) {
  const router = useRouter()

  useEffect(() => {
    if (!unitId) return
    const topic = agendaTopic(unitId)
    let channel: RealtimeChannel | null = null
    let poll: number | null = null
    let debounce: number | null = null
    let disposed = false

    const refresh = () => {
      if (debounce !== null) window.clearTimeout(debounce)
      debounce = window.setTimeout(() => router.refresh(), AGENDA_REFRESH_DEBOUNCE_MS)
    }

    const startPolling = () => {
      if (poll === null) poll = window.setInterval(refresh, AGENDA_POLL_MS)
    }
    const stopPolling = () => {
      if (poll !== null) window.clearInterval(poll)
      poll = null
    }

    const disconnect = () => {
      stopPolling()
      const supabase = getSupabaseBrowserClient()
      if (channel && supabase) void supabase.removeChannel(channel)
      channel = null
    }

    const connect = async () => {
      const supabase = agendaRealtimeEnabled() ? getSupabaseBrowserClient() : null
      if (!supabase) {
        startPolling()
        return
      }
      await supabase.realtime.setAuth()
      if (disposed || document.visibilityState !== 'visible' || channel) return
      channel = supabase
        .channel(topic, { config: { private: true } })
        .on('broadcast', { event: 'changed' }, refresh)
        .subscribe((status) => {
          if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) stopPolling()
          if (
            status === REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR ||
            status === REALTIME_SUBSCRIBE_STATES.TIMED_OUT
          ) {
            startPolling()
          }
        })
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refresh()
        void connect()
      } else {
        disconnect()
      }
    }

    if (document.visibilityState === 'visible') void connect()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      if (debounce !== null) window.clearTimeout(debounce)
      disconnect()
    }
  }, [unitId, router])
}
