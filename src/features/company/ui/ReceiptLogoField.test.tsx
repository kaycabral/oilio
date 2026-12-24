import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReceiptLogoField } from './ReceiptLogoField'

vi.mock('@/features/company/adapters/org-logo.actions', () => ({
  uploadOrgLogo: vi.fn(),
  removeOrgLogo: vi.fn(),
}))

const base = { orgName: 'Loja', canManage: true }

describe('ReceiptLogoField', () => {
  it('falls back to the public logo until the receipt has its own', () => {
    render(
      <ReceiptLogoField {...base} receiptLogoUrl={null} publicLogoUrl="https://x.test/logo.webp" />,
    )
    expect(screen.getByText(/Usando a logo do negócio/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Logo do cupom de Loja' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enviar outra logo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Usar a do negócio' })).not.toBeInTheDocument()
  })

  it('offers to swap the receipt logo or go back to the public one', () => {
    render(
      <ReceiptLogoField
        {...base}
        receiptLogoUrl="https://x.test/receipt.png"
        publicLogoUrl={null}
      />,
    )
    expect(screen.getByText(/Logo própria do cupom/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Trocar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Usar a do negócio' })).toBeInTheDocument()
  })

  it('refuses a non-image before previewing', async () => {
    render(<ReceiptLogoField {...base} receiptLogoUrl={null} publicLogoUrl={null} />)
    expect(screen.getByText('Sem logo')).toBeInTheDocument()
    const picker = screen.getByLabelText('Arquivo da logo do cupom')
    Object.defineProperty(picker, 'files', {
      value: [new File(['x'], 'a.svg', { type: 'image/svg+xml' })],
    })
    picker.dispatchEvent(new Event('change', { bubbles: true }))
    expect(await screen.findByText('Envie uma imagem PNG, JPG ou WebP.')).toBeInTheDocument()
  })
})
