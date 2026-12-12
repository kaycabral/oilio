import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StuckNfceBanner } from './StuckNfceBanner'

describe('StuckNfceBanner', () => {
  it('shows nothing when no invoice is stuck', () => {
    const { container } = render(<StuckNfceBanner orderIds={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('links the one stuck sale', () => {
    render(<StuckNfceBanner orderIds={['ord-1']} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Uma nota fiscal não foi confirmada')
    expect(screen.getByRole('link', { name: 'Abrir a venda' })).toHaveAttribute(
      'href',
      '/orders/ord-1',
    )
  })

  it('counts and links every stuck sale', () => {
    render(<StuckNfceBanner orderIds={['ord-1', 'ord-2']} />)
    expect(screen.getByRole('alert')).toHaveTextContent('2 notas fiscais não foram confirmadas')
    expect(screen.getAllByRole('link')).toHaveLength(2)
  })
})
