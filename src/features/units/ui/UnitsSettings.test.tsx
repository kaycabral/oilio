import type { Unit, UnitAgendaConfig } from '@/domain'
import type { OrganizationsSectionData } from '@/features/settings/adapters/settings-loaders'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { UnitsSettings } from './UnitsSettings'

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

function buildUnit(overrides: Partial<Unit> = {}): Unit {
  return {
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
    ...overrides,
  }
}

const centro = buildUnit()
const norte = buildUnit({ id: 'unit-2', name: 'Unidade Norte', slug: 'norte' })

describe('UnitsSettings', () => {
  it('lists units without marking or switching the active one', () => {
    render(<UnitsSettings units={[centro, norte]} manage={false} onCreate={null} />)
    expect(screen.getByText('Unidade Centro')).toBeInTheDocument()
    expect(screen.getByText('Unidade Norte')).toBeInTheDocument()
    expect(screen.queryByLabelText('Unidade atual')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Unidade Norte' })).not.toBeInTheDocument()
  })

  it('shows management details and actions to a manager', async () => {
    loadOrganizationsSection.mockResolvedValue({
      ok: true,
      data: { units: [{ ...centro, canDelete: true }], canManage: true, canDelete: true },
    })
    render(<UnitsSettings units={[centro]} manage onCreate={vi.fn()} />)
    expect(await screen.findByText(/Horário fixo · Informal/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Ações da unidade Unidade Centro' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Nova unidade' })).toBeInTheDocument()
  })

  it('opens the edit dialog from the row menu', async () => {
    loadOrganizationsSection.mockResolvedValue({
      ok: true,
      data: { units: [{ ...centro, canDelete: true }], canManage: true, canDelete: true },
    })
    render(<UnitsSettings units={[centro]} manage onCreate={null} />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ações da unidade Unidade Centro' }),
    )
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    expect(await screen.findByRole('dialog', { name: 'Editar unidade' })).toBeInTheDocument()
  })

  it('hides create and management from a member who cannot manage', () => {
    render(<UnitsSettings units={[]} manage={false} onCreate={null} />)
    expect(screen.getByText(/Nenhuma unidade ainda/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Nova unidade' })).not.toBeInTheDocument()
  })
})
