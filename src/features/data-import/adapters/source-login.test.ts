import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { loginToSource } from './source-login'

vi.mock('server-only', () => ({}))

function reply(status: number, body: unknown) {
  const fetch = vi.fn((_input: string, _init: RequestInit) =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

beforeEach(() => {
  vi.stubEnv('DATA_IMPORT_URL', 'https://core.test/functions/v1/data-import')
  vi.stubEnv('DATA_IMPORT_TOKEN', 't'.repeat(32))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('loginToSource', () => {
  it('sends the credentials to the private service with its token and returns the session', async () => {
    const fetch = reply(200, { session: 'sess' })
    expect(await loginToSource('cashbarber', 'dono@x.com', 'p')).toEqual({
      ok: true,
      session: 'sess',
    })
    const [url, init] = fetch.mock.calls[0] ?? []
    expect(url).toBe('https://core.test/functions/v1/data-import/login')
    expect(init?.headers).toMatchObject({ 'x-oilio-import-token': 't'.repeat(32) })
    expect(init?.body).toBe(
      JSON.stringify({ source: 'cashbarber', email: 'dono@x.com', password: 'p' }),
    )
  })

  it('passes on why the source refused', async () => {
    reply(200, { failure: 'invalid_credentials' })
    expect(await loginToSource('cashbarber', 'a@b.c', 'p')).toEqual({
      ok: false,
      failure: 'invalid_credentials',
    })
  })

  it('is unavailable when the service refuses, answers garbage or is not configured', async () => {
    reply(404, {})
    expect(await loginToSource('cashbarber', 'a@b.c', 'p')).toEqual({
      ok: false,
      failure: 'unavailable',
    })
    reply(200, { nope: true })
    expect((await loginToSource('cashbarber', 'a@b.c', 'p')).ok).toBe(false)
    vi.stubEnv('DATA_IMPORT_TOKEN', '')
    expect(await loginToSource('cashbarber', 'a@b.c', 'p')).toEqual({
      ok: false,
      failure: 'unavailable',
    })
  })
})
