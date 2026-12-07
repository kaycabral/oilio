import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  payNow: vi.fn(() => Promise.resolve({ ok: false as const, error: 'falhou' })),
  refresh: vi.fn(),
  params: new URLSearchParams(),
}))

vi.mock('@/features/billing/adapters/checkout.actions', () => ({ payNow: mocks.payNow }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  useSearchParams: () => mocks.params,
}))

import { PaymentDueBanner, type PaymentDueBannerProps } from './PaymentDueBanner'

const base: PaymentDueBannerProps = {
  orgId: 'org-1',
  unitId: 'unit-1',
  phase: 'notice',
  restrictsAt: '2026-12-20T15:00:00.000Z',
  daysLeft: 14,
  canPay: true,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.params = new URLSearchParams()
  localStorage.clear()
})

describe('PaymentDueBanner', () => {
  it('tells the owner the deadline and pays in one tap', async () => {
    render(<PaymentDueBanner {...base} />)

    expect(screen.getByText('Pagamento do plano Pro pendente.')).toBeInTheDocument()
    expect(screen.getByText(/Regularize até 20\/12/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Pagar agora' }))
    expect(mocks.payNow).toHaveBeenCalledOnce()
  })

  it('gives the team no pay button, only who to ask', () => {
    render(<PaymentDueBanner {...base} phase="restricted" canPay={false} />)

    expect(screen.getByText('Recursos do Pro pausados.')).toBeInTheDocument()
    expect(screen.getByText('Avise o responsável pela conta.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pagar agora' })).not.toBeInTheDocument()
  })

  it('opens the warning dialog once a day', async () => {
    const { unmount } = render(<PaymentDueBanner {...base} phase="warning" daysLeft={3} />)

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Lembrar amanhã' }))
    unmount()

    render(<PaymentDueBanner {...base} phase="warning" daysLeft={3} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows "confirmando" back from Stripe instead of asking to pay again', () => {
    mocks.params = new URLSearchParams('pagamento=1')
    render(<PaymentDueBanner {...base} phase="warning" />)

    expect(screen.getByText('Confirmando seu pagamento…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pagar agora' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
