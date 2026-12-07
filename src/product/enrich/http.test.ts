import { describe, expect, it } from 'vitest'
import { createFetchText } from './http'
import { SourceUnavailableError } from './types'

function respond(status: number, body = 'ok'): typeof fetch {
  return () => Promise.resolve(new Response(body, { status }))
}

describe('createFetchText', () => {
  it('returns the body on success and null on a missing page', async () => {
    expect(await createFetchText({ fetchImpl: respond(200, 'html') })('https://a.com/x')).toBe(
      'html',
    )
    expect(await createFetchText({ fetchImpl: respond(404) })('https://a.com/x')).toBeNull()
  })

  it('signals an unavailable source on rate limit, server error or network failure', async () => {
    await expect(createFetchText({ fetchImpl: respond(429) })('https://a.com/x')).rejects.toThrow(
      SourceUnavailableError,
    )
    await expect(createFetchText({ fetchImpl: respond(503) })('https://a.com/x')).rejects.toThrow(
      'source unavailable: https://a.com/x',
    )
    const offline: typeof fetch = () => Promise.reject(new TypeError('offline'))
    await expect(createFetchText({ fetchImpl: offline })('https://a.com/x')).rejects.toThrow(
      SourceUnavailableError,
    )
  })

  it('spaces requests to the same host only', async () => {
    let clock = 1000
    const waits: number[] = []
    const fetchText = createFetchText({
      fetchImpl: respond(200),
      minIntervalMs: 1500,
      now: () => clock,
      sleep: (ms) => {
        waits.push(ms)
        clock += ms
        return Promise.resolve()
      },
    })
    await fetchText('https://a.com/1')
    clock += 500
    await fetchText('https://a.com/2')
    await fetchText('https://b.com/1')
    clock += 5000
    await fetchText('https://a.com/3')
    expect(waits).toEqual([1000])
  })

  it('waits with the real timer by default', async () => {
    const fetchText = createFetchText({ fetchImpl: respond(200), minIntervalMs: 5 })
    await fetchText('https://a.com/1')
    await expect(fetchText('https://a.com/2')).resolves.toBe('ok')
  })
})
