import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('instrumentation (boot) — placement regression guard', () => {
  it('lives inside src/, not the app root (the misplacement that caused the 500)', () => {
    expect(
      existsSync(resolve(process.cwd(), 'src/instrumentation.ts')),
      'instrumentation.ts must be in src/ — with a src/ folder Next only runs register() from there',
    ).toBe(true)
    expect(
      existsSync(resolve(process.cwd(), 'instrumentation.ts')),
      'a root-level instrumentation.ts is dead: Next ignores it when a src/ folder exists',
    ).toBe(false)
  })
})
