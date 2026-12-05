import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EmailOtpSignIn } from './email-otp-sign-in'

const actions = vi.hoisted(() => ({ send: vi.fn(), verify: vi.fn() }))
vi.mock('@/shared/auth/email-otp.actions', () => ({
  sendEmailOtpAction: actions.send,
  verifyEmailOtpAction: actions.verify,
}))

const replace = vi.fn<(url: string) => void>()

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

async function requestCode(): Promise<void> {
  actions.send.mockResolvedValue({ ok: true })
  render(<EmailOtpSignIn next="/agenda" />)
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continuar com e-mail' }))
  await screen.findByLabelText('Código')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Tente enviar novamente' })).toBeEnabled(),
  )
}

describe('EmailOtpSignIn', () => {
  it('sends the code, verifies it and opens next', async () => {
    vi.stubGlobal('location', { ...window.location, replace })
    actions.verify.mockResolvedValue({ ok: true })
    await requestCode()
    expect(actions.send).toHaveBeenCalledWith('ana@example.com', '/agenda')
    expect(screen.getByText(/ana@example.com/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Código'), { target: { value: '12a3456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verificar código' }))

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/agenda'))
    expect(actions.verify).toHaveBeenCalledWith('ana@example.com', '123456')
  })

  it('shows the send error and stays on the e-mail step', async () => {
    actions.send.mockResolvedValue({ ok: false, error: 'Informe um e-mail válido.' })
    render(<EmailOtpSignIn next="/" />)
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar com e-mail' }))
    expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Código')).not.toBeInTheDocument()
  })

  it('shows a wrong-code error and lets the user go back', async () => {
    actions.verify.mockResolvedValue({ ok: false, error: 'Código inválido ou expirado.' })
    await requestCode()
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: '000000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verificar código' }))
    expect(await screen.findByText('Código inválido ou expirado.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Alterar endereço de e-mail' }))
    expect(screen.getByLabelText('E-mail')).toBeInTheDocument()
  })

  it('resends the code', async () => {
    await requestCode()
    fireEvent.click(screen.getByRole('button', { name: 'Tente enviar novamente' }))
    await waitFor(() => expect(actions.send).toHaveBeenCalledTimes(2))
  })
})
