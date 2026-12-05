import { DEV_USER } from '@/shared/auth/dev-user'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { OAuthSignInButtons } from './oauth-sign-in-buttons'

const startSignIn = vi.fn<() => Promise<void>>()
const hookNext = vi.fn<(next: string) => void>()
vi.mock('@cbrl/supabase/react', () => ({
  useGoogleSignIn: (options: { next: string }) => {
    hookNext(options.next)
    return { signIn: startSignIn, pending: false }
  },
}))

vi.mock('./email-otp-sign-in', () => ({
  EmailOtpSignIn: ({ leading }: { leading?: React.ReactNode }) => leading,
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

  describe('in development', () => {
    const replace = vi.fn<(url: string) => void>()

    function stubDev(status: number): ReturnType<typeof vi.fn> {
      vi.stubEnv('NODE_ENV', 'development')
      vi.stubGlobal('location', { ...window.location, replace })
      const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status })))
      vi.stubGlobal('fetch', fetchMock)
      return fetchMock
    }

    it('signs in as the seeded dev user and opens next', async () => {
      const fetchMock = stubDev(200)

      clickGoogle()

      await waitFor(() => expect(replace).toHaveBeenCalledWith('/agenda'))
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
      expect(replace).not.toHaveBeenCalled()
    })
  })
})
