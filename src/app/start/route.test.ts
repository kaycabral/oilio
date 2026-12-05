import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  resolvePostAuthDestination: vi.fn(),
}))

vi.mock('@/shared/auth/session', () => ({ getSessionUser: mocks.getSessionUser }))
vi.mock('@/shared/identity/post-auth-destination', () => ({
  resolvePostAuthDestination: mocks.resolvePostAuthDestination,
}))

import { GET } from './route'

const ORIGIN = 'https://oilio.test'

function launch(): NextRequest {
  return new NextRequest(new URL('/start?source=pwa', ORIGIN))
}

beforeEach(() => {
  mocks.getSessionUser.mockReset()
  mocks.resolvePostAuthDestination.mockReset()
})

describe('GET /start', () => {
  it('sends a signed-in user to their post-auth destination', async () => {
    mocks.getSessionUser.mockResolvedValue({ uid: 'user-1' })
    mocks.resolvePostAuthDestination.mockResolvedValue('/dashboard')
    const res = await GET(launch())
    expect(mocks.resolvePostAuthDestination).toHaveBeenCalledWith('user-1')
    expect(res.headers.get('location')).toBe(`${ORIGIN}/dashboard`)
  })

  it('sends a visitor without a session to the login, not the landing', async () => {
    mocks.getSessionUser.mockResolvedValue(null)
    const res = await GET(launch())
    expect(res.headers.get('location')).toBe(`${ORIGIN}/login`)
    expect(mocks.resolvePostAuthDestination).not.toHaveBeenCalled()
  })
})
