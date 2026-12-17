import { EMPTY_AGENDA_CONFIG, type Unit } from '@/domain'
import type { UnitBookingData } from '@/features/units/adapters/unit-booking.actions'
import { UNIT_REQUIREMENTS } from '@/features/units/core/publish-readiness'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UnitBookingSettings } from './UnitBookingSettings'

const loadUnitBooking = vi.fn<(unitId: string) => Promise<UnitBookingData | null>>()
vi.mock('@/features/units/adapters/unit-booking.actions', () => ({
  loadUnitBooking: (unitId: string) => loadUnitBooking(unitId),
}))

const unit: Unit = {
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
  agenda: {
    mode: 'appointment',
    businessHours: {
      monday: { open: '09:00', close: '18:00' },
      tuesday: null,
      wednesday: null,
      thursday: null,
      friday: null,
      saturday: null,
      sunday: null,
    },
    slotMinutes: 30,
    cancellationPolicy: { enabled: true, minNoticeMinutes: 120 },
    confirmationTemplates: { confirmation: 'c', reminder: 'r', cancellation: 'x' },
  },
  archivedAt: null,
  fiscal: { kind: 'informal' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('UnitBookingSettings', () => {
  it('shows the unit live with every requirement met and its booking QR', async () => {
    loadUnitBooking.mockResolvedValue({
      readiness: { ready: true, missing: [] },
      qr: { url: 'https://oilio.test/c/x', svg: '<svg></svg>', unitSlug: 'centro' },
    })
    render(<UnitBookingSettings unit={unit} />)
    expect(await screen.findByText('No ar')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Requisitos do agendamento online' })
    expect(list).toHaveTextContent(UNIT_REQUIREMENTS.service)
    expect(screen.getByRole('img', { name: 'QR code para https://oilio.test/c/x' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Copiar link' })).toBeInTheDocument()
  })

  it('lists what is missing and has no QR while the unit is not bookable', async () => {
    loadUnitBooking.mockResolvedValue({
      readiness: { ready: false, missing: [UNIT_REQUIREMENTS.memberOperation] },
      qr: null,
    })
    render(<UnitBookingSettings unit={unit} />)
    expect(await screen.findByText('Fora do ar')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Falta')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Copiar link' })).not.toBeInTheDocument()
  })

  it('renders nothing for a unit without appointments', () => {
    loadUnitBooking.mockResolvedValue(null)
    const { container } = render(
      <UnitBookingSettings unit={{ ...unit, agenda: EMPTY_AGENDA_CONFIG }} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
