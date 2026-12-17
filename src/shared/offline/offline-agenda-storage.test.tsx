import { describe, expect, it, vi } from 'vitest'
import {
  forgetOfflineAgenda,
  OFFLINE_AGENDA_STORAGE_KEY,
  readOfflineAgenda,
  saveOfflineAgenda,
  subscribeOfflineAgenda,
} from './offline-agenda-storage'
import { forgetOfflinePages } from './service-worker'

describe('offline agenda storage', () => {
  it('saves, announces and forgets the snapshot', () => {
    const onChange = vi.fn()
    const stop = subscribeOfflineAgenda(onChange)
    saveOfflineAgenda('{"a":1}')
    expect(readOfflineAgenda()).toBe('{"a":1}')
    forgetOfflineAgenda()
    expect(readOfflineAgenda()).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(2)
    stop()
    saveOfflineAgenda('{}')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('is cleared with the offline pages on sign out', async () => {
    window.localStorage.setItem(OFFLINE_AGENDA_STORAGE_KEY, '{}')
    await forgetOfflinePages()
    expect(readOfflineAgenda()).toBeNull()
  })
})
