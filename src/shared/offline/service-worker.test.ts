import { describe, expect, it } from 'vitest'
import { offlineEnabled } from './service-worker'

describe('offlineEnabled', () => {
  it('is on unless switched off', () => {
    expect(offlineEnabled(undefined)).toBe(true)
    expect(offlineEnabled('')).toBe(true)
    expect(offlineEnabled('on')).toBe(true)
    expect(offlineEnabled('off')).toBe(false)
    expect(offlineEnabled(' OFF ')).toBe(false)
  })
})
