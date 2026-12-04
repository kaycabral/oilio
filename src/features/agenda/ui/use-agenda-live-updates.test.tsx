import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AGENDA_POLL_MS,
  AGENDA_REFRESH_DEBOUNCE_MS,
  useAgendaLiveUpdates,
} from './use-agenda-live-updates'

const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

type Handler = () => void
const realtime = vi.hoisted(() => {
  const state: { onChanged: Handler | null; topic: string | null; removed: number } = {
    onChanged: null,
    topic: null,
    removed: 0,
  }
  const channel = {
    on: (_type: string, _filter: unknown, cb: Handler) => {
      state.onChanged = cb
      return channel
    },
    subscribe: (cb: (status: string) => void) => {
      cb('SUBSCRIBED')
      return channel
    },
  }
  const client = {
    realtime: { setAuth: () => Promise.resolve() },
    channel: (topic: string) => {
      state.topic = topic
      return channel
    },
    removeChannel: () => {
      state.removed += 1
      return Promise.resolve('ok')
    },
  }
  return { state, client, enabled: { value: true } }
})
vi.mock('@cbrl/supabase/client', () => ({
  getSupabaseBrowserClient: () => (realtime.enabled.value ? realtime.client : null),
}))

function setVisibility(v: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: v, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  refresh.mockReset()
  realtime.state.onChanged = null
  realtime.state.topic = null
  realtime.state.removed = 0
  realtime.enabled.value = true
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useAgendaLiveUpdates', () => {
  it('joins the unit topic and refreshes (debounced) on a change signal', async () => {
    renderHook(() => useAgendaLiveUpdates('u1'))
    await vi.waitFor(() => expect(realtime.state.onChanged).not.toBeNull())
    expect(realtime.state.topic).toBe('agenda:u1')
    realtime.state.onChanged?.()
    realtime.state.onChanged?.()
    vi.advanceTimersByTime(AGENDA_REFRESH_DEBOUNCE_MS)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('disconnects when hidden and catches up when shown again', async () => {
    renderHook(() => useAgendaLiveUpdates('u1'))
    await vi.waitFor(() => expect(realtime.state.onChanged).not.toBeNull())
    setVisibility('hidden')
    expect(realtime.state.removed).toBe(1)
    setVisibility('visible')
    vi.advanceTimersByTime(AGENDA_REFRESH_DEBOUNCE_MS)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('polls when Realtime is unavailable', () => {
    realtime.enabled.value = false
    renderHook(() => useAgendaLiveUpdates('u1'))
    vi.advanceTimersByTime(AGENDA_POLL_MS + AGENDA_REFRESH_DEBOUNCE_MS)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('does nothing without an active unit', () => {
    renderHook(() => useAgendaLiveUpdates(null))
    vi.advanceTimersByTime(AGENDA_POLL_MS * 2)
    expect(refresh).not.toHaveBeenCalled()
    expect(realtime.state.topic).toBeNull()
  })
})
