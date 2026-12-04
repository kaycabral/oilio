import { isSupabaseConfigured } from '@cbrl/supabase'
import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CHARGEABLE_TIER_SLUGS, PricingTiers, tiersMatchDomain } from './PricingTiers'

vi.mock('@cbrl/supabase', () => ({
  isSupabaseConfigured: vi.fn(),
}))

describe('PricingTiers', () => {
  it('the UI cards match the domain tier catalog (no packaging↔enforcement drift)', () => {
    expect(tiersMatchDomain()).toBe(true)
    expect([...CHARGEABLE_TIER_SLUGS].sort()).toEqual(['free', 'pro'])
  })

  it('renders the three tiers with paid CTAs to the owner signup, carrying the plan intent', () => {
    vi.mocked(isSupabaseConfigured).mockReturnValue(true)
    render(<PricingTiers />)
    expect(screen.getByText('Grátis')).toBeInTheDocument()
    expect(screen.getByText('Pro')).toBeInTheDocument()
    expect(screen.getByText('Max')).toBeInTheDocument()
    expect(screen.getByText('Recomendado')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Assinar o Pro' })).toHaveAttribute(
      'href',
      '/signup/business?intent=pro',
    )
    expect(screen.getByRole('button', { name: 'Em breve' })).toBeDisabled()
  })

  it('defaults to the annual price and switches to monthly via the toggle', async () => {
    const user = userEvent.setup()
    vi.mocked(isSupabaseConfigured).mockReturnValue(true)
    render(<PricingTiers />)
    expect(screen.getByRole('tab', { name: /Anual/ })).toHaveAttribute('aria-selected', 'true')
    const [, proAnnual] = screen.getAllByRole('group', { name: 'Preço anual' })
    const [, proMonthly] = screen.getAllByRole('group', { name: 'Preço mensal' })
    expect(proAnnual).toHaveTextContent('R$ 124')
    expect(proAnnual).toHaveClass('group-data-[cycle=monthly]/pricing:hidden')
    expect(proMonthly).toHaveTextContent('R$ 149')
    expect(proMonthly).toHaveClass('group-data-[cycle=annual]/pricing:hidden')

    await user.click(screen.getByRole('tab', { name: 'Mensal' }))
    expect(screen.getByRole('tab', { name: 'Mensal' })).toHaveAttribute('aria-selected', 'true')
  })

  it('hides plan CTAs when auth is not configured', () => {
    vi.mocked(isSupabaseConfigured).mockReturnValue(false)
    render(<PricingTiers />)
    expect(screen.getByText('Grátis')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Assinar o Pro' })).not.toBeInTheDocument()
  })

  it('never truncates the annual price note (no line-clamp) so md 2-col keeps it whole', () => {
    vi.mocked(isSupabaseConfigured).mockReturnValue(true)
    render(<PricingTiers />)
    const annualNotes = screen.getAllByText(/Cobrado anualmente/)
    expect(annualNotes.length).toBeGreaterThan(0)
    for (const note of annualNotes) {
      expect(note).not.toHaveClass('line-clamp-2')
    }
  })
})
