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
vi.mock('@/features/units/adapters/units.actions', () => ({ deleteUnit: vi.fn() }))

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
  it('marks the active unit and selects another one on tap', async () => {
    const onSelect = vi.fn()
    render(
      <UnitsSettings
        units={[centro, norte]}
        activeUnitId="unit-1"
        manage={false}
        onSelect={onSelect}
        onCreate={null}
      />,
    )
    expect(screen.getByLabelText('Unidade atual')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Unidade Norte' }))
    expect(onSelect).toHaveBeenCalledWith('unit-2')
  })

  it('shows management details and actions to a manager', async () => {
    loadOrganizationsSection.mockResolvedValue({
      ok: true,
      data: { units: [{ ...centro, canDelete: true }], canManage: true, canDelete: true },
    })
    render(
      <UnitsSettings
        units={[centro]}
        activeUnitId="unit-1"
        manage
        onSelect={null}
        onCreate={vi.fn()}
      />,
    )
    expect(await screen.findByText(/Horário fixo · Informal/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Ações da unidade Unidade Centro' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Nova unidade' })).toBeInTheDocument()
  })

  it('hides create and management from a member who cannot manage', () => {
    render(
      <UnitsSettings
        units={[]}
        activeUnitId={null}
        manage={false}
        onSelect={null}
        onCreate={null}
      />,
    )
    expect(screen.getByText(/Nenhuma unidade ainda/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Nova unidade' })).not.toBeInTheDocument()
  })
})
