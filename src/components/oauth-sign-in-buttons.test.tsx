import { DEV_USER } from '@/shared/auth/dev-user'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { OAuthSignInButtons } from './oauth-sign-in-buttons'

const startSignIn = vi.fn<() => Promise<void>>()
const startMicrosoft = vi.fn<() => Promise<void>>()
const hookNext = vi.fn<(next: string) => void>()
vi.mock('@cbrl/supabase/react', () => ({
  useGoogleSignIn: (options: { next: string }) => {
    hookNext(options.next)
    return { signIn: startSignIn, pending: false }
  },
  useMicrosoftSignIn: (options: { next: string }) => {
    hookNext(options.next)
    return { signIn: startMicrosoft, pending: false }
  },
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

function clickGoogle(): void {
  render(<OAuthSignInButtons next="/agenda" />)
  fireEvent.click(screen.getByRole('button', { name: 'Continuar com Google' }))
}

describe('OAuthSignInButtons', () => {
  afterEach(() => {
    vi.resetAllMocks()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('starts the Google redirect outside development', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    clickGoogle()

    await waitFor(() => expect(startSignIn).toHaveBeenCalledOnce())
    expect(fetchMock).not.toHaveBeenCalled()
    expect(hookNext).toHaveBeenCalledWith('/agenda')
  })

  it('starts the Microsoft redirect outside development', async () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<OAuthSignInButtons next="/agenda" />)

    fireEvent.click(screen.getByRole('button', { name: 'Continuar com Microsoft' }))

    await waitFor(() => expect(startMicrosoft).toHaveBeenCalledOnce())
    expect(startSignIn).not.toHaveBeenCalled()
  })

  describe('in development', () => {
    const assign = vi.fn<(url: string) => void>()

    function stubDev(status: number): ReturnType<typeof vi.fn> {
      vi.stubEnv('NODE_ENV', 'development')
      vi.stubGlobal('location', { ...window.location, assign })
      const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status })))
      vi.stubGlobal('fetch', fetchMock)
      return fetchMock
    }

    it('signs in as the seeded dev user and opens next', async () => {
      const fetchMock = stubDev(200)

      clickGoogle()

      await waitFor(() => expect(assign).toHaveBeenCalledWith('/agenda'))
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/e2e-signin',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ email: DEV_USER.email, password: DEV_USER.password }),
        }),
      )
      expect(startSignIn).not.toHaveBeenCalled()
    })

    it('falls back to the Google redirect when the test route is off', async () => {
      stubDev(404)

      clickGoogle()

      await waitFor(() => expect(startSignIn).toHaveBeenCalledOnce())
      expect(assign).not.toHaveBeenCalled()
    })
  })
})
