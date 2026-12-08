import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  useCapability: vi.fn<(cap: string) => boolean>(() => false),
}))

vi.mock('@/shared/org/org-context', () => ({
  useCapability: mocks.useCapability,
}))

const startCheckout = vi.hoisted(() =>
  vi.fn((_form: FormData) => Promise.resolve({ ok: true as const })),
)
vi.mock('@/features/billing/adapters/checkout.actions', () => ({ startCheckout }))

import { UpgradeCta, UpgradeGate } from './UpgradeGate'

beforeEach(() => {
  mocks.useCapability.mockReset()
})

describe('UpgradeGate', () => {
  it('renders children untouched when the capability is unlocked', () => {
    mocks.useCapability.mockReturnValue(true)
    render(
      <UpgradeGate capability="plans.recurring">
        <button type="button">Novo plano</button>
      </UpgradeGate>,
    )
    expect(screen.getByRole('button', { name: 'Novo plano' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fazer upgrade' })).not.toBeInTheDocument()
  })

  it('replaces children with the upgrade CTA when the capability is locked', () => {
    mocks.useCapability.mockReturnValue(false)
    render(
      <UpgradeGate capability="plans.recurring">
        <button type="button">Novo plano</button>
      </UpgradeGate>,
    )
    expect(screen.queryByRole('button', { name: 'Novo plano' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Fazer upgrade/ }).length).toBeGreaterThan(0)
    expect(screen.getByText(/recurso do Pro/i)).toBeInTheDocument()
  })
})

describe('UpgradeCta', () => {
  it('goes straight to the monthly Pro checkout, no stop in Settings', async () => {
    render(<UpgradeCta capability="reports.sales" />)
    expect(screen.getByText(/Relatórios são um recurso do Pro/i)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /Fazer upgrade/ })[0]!)
    await waitFor(() => expect(startCheckout).toHaveBeenCalledTimes(1))
    const form = startCheckout.mock.calls[0]?.[0]
    expect(form?.get('tier')).toBe('pro')
    expect(form?.get('cycle')).toBe('monthly')
    expect(screen.queryByRole('link', { name: /Fazer upgrade/ })).not.toBeInTheDocument()
  })

  it('reports.sales and units.unlimited render distinct copy', () => {
    const { rerender } = render(<UpgradeCta capability="reports.sales" />)
    expect(screen.getByText('Relatórios são um recurso do Pro')).toBeInTheDocument()
    rerender(<UpgradeCta capability="units.unlimited" />)
    expect(screen.getByText('Unidades adicionais são um recurso do Pro')).toBeInTheDocument()
  })
})
