import type { Unit, UnitAgendaConfig } from '@/domain'
import type { OrganizationsSectionData } from '@/features/settings/adapters/settings-loaders'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { UnitSettings } from './UnitSettings'

const loadOrganizationsSection = vi.fn<
  () => Promise<{
    ok: true
    data: Pick<OrganizationsSectionData, 'units' | 'canManage' | 'canDelete'>
  }>
>()
vi.mock('@/features/settings/adapters/settings-loaders', () => ({
  loadOrganizationsSection: () => loadOrganizationsSection(),
}))
vi.mock('@/features/units/adapters/units.actions', () => ({
  deleteUnit: vi.fn(),
  updateUnit: vi.fn(),
  checkUnitSlugAvailability: vi.fn(() => Promise.resolve({ ok: true, available: true })),
}))
vi.mock('@/features/units/adapters/unit-google-review.actions', () => ({
  loadUnitGoogleReview: vi.fn(() => Promise.resolve({ url: null })),
  saveUnitGoogleReview: vi.fn(),
}))
vi.mock('@/features/units/adapters/unit-google-business.actions', () => ({
  loadUnitGoogleBusiness: vi.fn(() => Promise.resolve(null)),
  connectUnitGoogleBusiness: vi.fn(),
  chooseUnitGoogleBusinessLocation: vi.fn(),
  saveUnitGoogleBusinessProfile: vi.fn(),
  disconnectUnitGoogleBusiness: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/hooks/use-cep-lookup', () => ({
  useCepLookup: () => ({ loading: false, data: null, error: null }),
}))
vi.mock('@/shared/org/org-context', () => ({
  useOrg: () => ({ org: { slug: 'barbearia-x' } }),
}))

const FIXED_AGENDA: UnitAgendaConfig = {
  mode: 'fixed',
  businessHours: {
    monday: null,
    tuesday: null,
    wednesday: null,
    thursday: null,
    friday: null,
    saturday: null,
    sunday: null,
  },
}

const centro: Unit = {
  id: 'unit-1',
  orgId: 't1',
  name: 'Unidade Centro',
  slug: 'centro',
  mobile: '5511999999999',
  email: null,
  address: {
    postalCode: '01000-000',
    state: 'SP',
    city: 'São Paulo',
    neighborhood: 'Centro',
    street: 'Rua A',
    number: '10',
    complement: null,
  },
  timezone: 'America/Sao_Paulo',
  agenda: FIXED_AGENDA,
  archivedAt: null,
  fiscal: { kind: 'informal' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function manager() {
  loadOrganizationsSection.mockResolvedValue({
    ok: true,
    data: { units: [{ ...centro, canDelete: true }], canManage: true, canDelete: true },
  })
}

describe('UnitSettings', () => {
  it('mostra o formulário da unidade atual, sem tag de plano nem criar unidade', async () => {
    manager()
    render(<UnitSettings unit={centro} manage />)
    expect(await screen.findByRole('textbox', { name: /^Nome\*?$/ })).toHaveValue('Unidade Centro')
    expect(screen.queryByText('Pro')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nova unidade/ })).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Excluir' })).toBeInTheDocument()
  })

  it('pede confirmação antes de excluir', async () => {
    manager()
    render(<UnitSettings unit={centro} manage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Excluir unidade')
  })

  it('quem não gerencia vê o formulário travado e sem excluir', () => {
    render(<UnitSettings unit={centro} manage={false} />)
    expect(screen.getByRole('textbox', { name: /^Nome\*?$/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument()
  })

  it('sem unidade ativa, avisa', () => {
    render(<UnitSettings unit={null} manage />)
    expect(screen.getByText('Nenhuma unidade selecionada.')).toBeInTheDocument()
  })
})
