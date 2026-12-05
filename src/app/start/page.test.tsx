import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  resolvePostAuthDestination: vi.fn(),
}))

vi.mock('@/shared/auth/session', () => ({ getSessionUser: mocks.getSessionUser }))
vi.mock('@/shared/identity/post-auth-destination', () => ({
  resolvePostAuthDestination: mocks.resolvePostAuthDestination,
}))
vi.mock('next/server', () => ({ connection: vi.fn(async () => {}) }))
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`__REDIRECT__:${path}`)
  },
}))

import { StartRedirect } from './page'

async function destination(): Promise<string> {
  try {
    await StartRedirect()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (msg.startsWith('__REDIRECT__:')) return msg.slice('__REDIRECT__:'.length)
    throw err
  }
  throw new Error('Expected a redirect')
}

beforeEach(() => {
  mocks.getSessionUser.mockReset()
  mocks.resolvePostAuthDestination.mockReset()
})

describe('/start', () => {
  it('sends a signed-in user to their post-auth destination', async () => {
    mocks.getSessionUser.mockResolvedValue({ uid: 'user-1' })
    mocks.resolvePostAuthDestination.mockResolvedValue('/onboarding')
    expect(await destination()).toBe('/onboarding')
    expect(mocks.resolvePostAuthDestination).toHaveBeenCalledWith('user-1')
  })

  it('sends a visitor without a session to the login, not the landing', async () => {
    mocks.getSessionUser.mockResolvedValue(null)
    expect(await destination()).toBe('/login')
    expect(mocks.resolvePostAuthDestination).not.toHaveBeenCalled()
  })
})
