import { describe, expect, it } from 'vitest'
import {
  FISCAL_FUNCTION_TIMEOUT_MS,
  isFiscalFunctionOutcome,
  transportFailure,
} from './fiscal-function'

describe('transportFailure', () => {
  it('maps the invoke timeout to timeout', () => {
    expect(transportFailure(new DOMException('aborted', 'AbortError'))).toEqual({
      ok: false,
      error: 'timeout',
    })
  })

  it('maps an AbortSignal.timeout abort to timeout', () => {
    expect(transportFailure(new DOMException('late', 'TimeoutError')).error).toBe('timeout')
  })

  it('maps any other transport failure to service_unavailable', () => {
    expect(transportFailure(new TypeError('fetch failed')).error).toBe('service_unavailable')
    expect(transportFailure(null).error).toBe('service_unavailable')
    expect(transportFailure('AbortError').error).toBe('service_unavailable')
  })
})

describe('isFiscalFunctionOutcome', () => {
  it('accepts a body with ok', () => {
    expect(isFiscalFunctionOutcome({ ok: false, error: 'x' })).toBe(true)
  })

  it('rejects anything else', () => {
    expect(isFiscalFunctionOutcome(null)).toBe(false)
    expect(isFiscalFunctionOutcome('ok')).toBe(false)
    expect(isFiscalFunctionOutcome({ error: 'x' })).toBe(false)
  })
})

it('gives up before the Vercel function limit', () => {
  expect(FISCAL_FUNCTION_TIMEOUT_MS).toBeLessThan(60_000)
})
