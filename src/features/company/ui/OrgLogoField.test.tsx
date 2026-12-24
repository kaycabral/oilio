import type { Org } from '@/domain'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CompanyForm } from './CompanyForm'

vi.mock('@/features/company/adapters/company.actions', () => ({
  updateCompany: vi.fn(),
}))

vi.mock('@/features/company/adapters/org-logo.actions', () => ({
  uploadOrgLogo: vi.fn(),
  removeOrgLogo: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

function buildOrg(logoUrl: string | null): Org {
  return {
    id: 't1',
    name: 'Barbearia do João',
    slug: 'barbearia-joao',
    vertical: 'barbershop',
    website: null,
    ownerUserId: 'u1',
    branding: { logoUrl, receiptLogoUrl: null, bannerUrl: null, description: null },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

describe('OrgLogoField', () => {
  it('offers to send a logo when there is none, with the initial as placeholder', () => {
    render(<CompanyForm org={buildOrg(null)} canManage />)
    expect(screen.getByRole('button', { name: 'Enviar logo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument()
    expect(screen.getByText('B')).toBeInTheDocument()
    expect(screen.getByText(/PNG, JPG ou WebP/)).toBeInTheDocument()
    expect(screen.queryByLabelText('URL do logo')).not.toBeInTheDocument()
  })

  it('offers to swap or remove an existing logo', () => {
    render(<CompanyForm org={buildOrg('https://example.com/logo.png')} canManage />)
    expect(screen.getByRole('button', { name: 'Trocar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remover' })).toBeInTheDocument()
  })

  it('refuses a non-image before sending', () => {
    render(<CompanyForm org={buildOrg(null)} canManage />)
    const picker = screen.getByLabelText('Arquivo da logo')
    const file = new File(['x'], 'a.svg', { type: 'image/svg+xml' })
    Object.defineProperty(picker, 'files', { value: [file] })
    picker.dispatchEvent(new Event('change', { bubbles: true }))
    expect(screen.getByText('Envie uma imagem PNG, JPG ou WebP.')).toBeInTheDocument()
  })
})
