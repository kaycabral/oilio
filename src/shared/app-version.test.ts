import { describe, expect, it } from 'vitest'
import { isNewerBuild } from './app-version'

describe('isNewerBuild', () => {
  it('flags a different build served by the server', () => {
    expect(isNewerBuild('abc', 'def')).toBe(true)
  })

  it('ignores the same build, unknown answers and unversioned bundles', () => {
    expect(isNewerBuild('abc', 'abc')).toBe(false)
    expect(isNewerBuild('abc', '')).toBe(false)
    expect(isNewerBuild('abc', undefined)).toBe(false)
    expect(isNewerBuild(null, 'def')).toBe(false)
  })
})
