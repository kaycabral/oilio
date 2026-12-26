import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UnitGoogleReviewSettings } from './UnitGoogleReviewSettings'

const loadUnitGoogleReview = vi.fn<() => Promise<{ url: string | null } | null>>()

vi.mock('@/features/units/adapters/unit-google-review.actions', () => ({
  loadUnitGoogleReview: () => loadUnitGoogleReview(),
  saveUnitGoogleReview: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

describe('UnitGoogleReviewSettings', () => {
  it('mostra o link salvo, ativo e com atalho para testar', async () => {
    loadUnitGoogleReview.mockResolvedValue({ url: 'https://g.page/r/abc/review' })
    render(<UnitGoogleReviewSettings unitId="u1" canManage />)
    expect(await screen.findByRole('textbox', { name: /Link para avaliar/ })).toHaveValue(
      'https://g.page/r/abc/review',
    )
    expect(screen.getByText('Ativo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Testar link/ })).toHaveAttribute(
      'href',
      'https://g.page/r/abc/review',
    )
  })

  it('sem link, fica desligado e sem atalho', async () => {
    loadUnitGoogleReview.mockResolvedValue({ url: null })
    render(<UnitGoogleReviewSettings unitId="u1" canManage={false} />)
    expect(await screen.findByRole('textbox', { name: /Link para avaliar/ })).toBeDisabled()
    expect(screen.getByText('Desligado')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Testar link/ })).not.toBeInTheDocument()
  })
})
