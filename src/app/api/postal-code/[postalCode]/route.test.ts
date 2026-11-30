import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getSessionUser: vi.fn() }))
vi.mock('@/shared/auth/session', () => ({ getSessionUser: mocks.getSessionUser }))

import { GET } from './route'

const fetchMock = vi.fn()

function call() {
  return GET(new Request('https://oilio.test/api/postal-code/[postalCode]/69057070'), {
    params: Promise.resolve({ postalCode: '69057070' }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('GET /api/postal-code/[postalCode]', () => {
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
})
