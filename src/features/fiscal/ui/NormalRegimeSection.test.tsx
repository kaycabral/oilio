import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NormalRegimeSection } from './NormalRegimeSection'

vi.mock('@/features/fiscal/adapters/nfce.actions', () => ({ saveNormalRegime: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

describe('NormalRegimeSection', () => {
  it('stays out until the company regime is known', () => {
    const { container } = render(
      <NormalRegimeSection unitId="u1" normalRegime={null} regime={null} canManage />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('stays out for the Simples, whose taxation needs no regime', () => {
    const { container } = render(
      <NormalRegimeSection unitId="u1" normalRegime={null} regime="simples_nacional" canManage />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows up without NFC-e settings, so a unit that issues only NF-e tells it too', () => {
    render(<NormalRegimeSection unitId="u1" normalRegime={null} regime="other" canManage />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      /As notas desta unidade não saem até o regime ser informado/,
    )
  })

  it('shows the told regime without the block', () => {
    render(<NormalRegimeSection unitId="u1" normalRegime="real" regime="other" canManage />)
    expect(screen.getByLabelText('Regime tributário')).toHaveTextContent('Lucro Real')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
