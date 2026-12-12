import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getSessionUser: vi.fn() }))
vi.mock('@/shared/auth/session', () => ({ getSessionUser: mocks.getSessionUser }))

import { GET } from './route'

const fetchMock = vi.fn<typeof fetch>()

function call() {
  return GET(new Request('https://oilio.test/api/tax-id/[taxId]/11222333000181'), {
    params: Promise.resolve({ taxId: '11222333000181' }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('GET /api/tax-id/[taxId]', () => {
  it('returns 401 without a session and never calls BrasilAPI', async () => {
    mocks.getSessionUser.mockResolvedValue(null)
    const res = await call()
    expect(res.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('proxies to BrasilAPI for a signed-in user', async () => {
    mocks.getSessionUser.mockResolvedValue({ uid: 'u1' })
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }))
    const res = await call()
    expect(res.status).toBe(404)
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('sends a User-Agent, without which BrasilAPI answers 403', async () => {
    mocks.getSessionUser.mockResolvedValue({ uid: 'u1' })
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }))
    await call()
    const init = fetchMock.mock.calls[0]?.[1]
    expect(new Headers(init?.headers).get('user-agent')).toBeTruthy()
  })
})
