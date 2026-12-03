import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  upsertUser: vi.fn(),
  configured: true,
}))

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers({ origin: 'https://www.oilio.com.br' })),
}))
vi.mock('@cbrl/log', () => ({ logger: { warn: vi.fn() } }))
vi.mock('./upsert-user', () => ({ upsertUser: mocks.upsertUser }))
vi.mock('@cbrl/supabase/server', () => ({
  createSupabaseServerClient: () =>
    Promise.resolve(
      mocks.configured
        ? { auth: { signInWithOtp: mocks.signInWithOtp, verifyOtp: mocks.verifyOtp } }
        : null,
    ),
}))

import { sendEmailOtpAction, verifyEmailOtpAction } from './email-otp.actions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.configured = true
})

describe('sendEmailOtpAction', () => {
  it('normalizes the e-mail and sends a code that can create the account', async () => {
    mocks.signInWithOtp.mockResolvedValue({ error: null })
    expect(await sendEmailOtpAction('  Ana@Example.com ')).toEqual({ ok: true })
    expect(mocks.signInWithOtp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      options: {
        shouldCreateUser: true,
        emailRedirectTo: 'https://www.oilio.com.br/auth/callback?next=%2Fdashboard',
      },
    })
  })

  it('rejects an invalid e-mail without calling Supabase', async () => {
    expect(await sendEmailOtpAction('nope')).toEqual({
      ok: false,
      error: 'Informe um e-mail válido.',
    })
    expect(mocks.signInWithOtp).not.toHaveBeenCalled()
  })

  it('asks to wait when rate limited', async () => {
    mocks.signInWithOtp.mockResolvedValue({
      error: { status: 429, code: 'over_email_send_rate_limit', name: 'AuthApiError' },
    })
    const result = await sendEmailOtpAction('ana@example.com')
    expect(result).toEqual({ ok: false, error: 'Aguarde um pouco antes de pedir outro código.' })
  })

  it('returns a generic error on other failures or no client', async () => {
    mocks.signInWithOtp.mockResolvedValue({ error: { status: 500, name: 'AuthApiError' } })
    expect((await sendEmailOtpAction('ana@example.com')).ok).toBe(false)
    mocks.configured = false
    expect((await sendEmailOtpAction('ana@example.com')).ok).toBe(false)
  })
})

describe('verifyEmailOtpAction', () => {
  const user = {
    id: 'auth-1',
    email: 'ana@example.com',
    app_metadata: {},
    user_metadata: {},
    email_confirmed_at: '2026-12-02T00:00:00Z',
  }

  it('verifies the code and upserts the user', async () => {
    mocks.verifyOtp.mockResolvedValue({ data: { user }, error: null })
    expect(await verifyEmailOtpAction('ana@example.com', '123456')).toEqual({ ok: true })
    expect(mocks.verifyOtp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      token: '123456',
      type: 'email',
    })
    expect(mocks.upsertUser).toHaveBeenCalledOnce()
  })

  it('rejects malformed codes locally', async () => {
    expect((await verifyEmailOtpAction('ana@example.com', '12ab56')).ok).toBe(false)
    expect(mocks.verifyOtp).not.toHaveBeenCalled()
  })

  it('reports a wrong or expired code without upserting', async () => {
    mocks.verifyOtp.mockResolvedValue({
      data: { user: null },
      error: { code: 'otp_expired', name: 'AuthApiError' },
    })
    expect(await verifyEmailOtpAction('ana@example.com', '123456')).toEqual({
      ok: false,
      error: 'Código inválido ou expirado.',
    })
    expect(mocks.upsertUser).not.toHaveBeenCalled()
  })
})
