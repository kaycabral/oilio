import type { Unit } from '@/domain'
import { EMPTY_ADDRESS, EMPTY_BUSINESS_HOURS } from '@/domain'
import { updateUnit } from '@/features/units/adapters/units.actions'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { UnitEditDialog } from './UnitEditDialog'

vi.mock('@/features/units/adapters/units.actions', () => ({
  createUnit: vi.fn(),
  updateUnit: vi.fn(),
  checkUnitSlugAvailability: vi.fn(() => Promise.resolve({ ok: true, available: true })),
}))

vi.mock('@/hooks/use-cep-lookup', () => ({
  useCepLookup: () => ({ loading: false, data: null, error: null }),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

vi.mock('@/shared/org/org-context', () => ({
  useOrg: () => ({ org: { slug: 'barbearia-x' } }),
}))

function buildUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'u1',
    orgId: 't1',
    name: 'Matriz',
    slug: 'matriz',
    mobile: '5511900000000',
    email: null,
    address: EMPTY_ADDRESS,
    timezone: 'America/Sao_Paulo',
    agenda: { mode: 'fixed', businessHours: EMPTY_BUSINESS_HOURS },
    archivedAt: null,
    fiscal: { kind: 'informal' },
    createdAt: '2026-05-18T00:00:00.000Z',
    updatedAt: '2026-05-18T00:00:00.000Z',
    ...overrides,
  }
}

describe('UnitEditDialog — WhatsApp + email (#825)', () => {
  it('renders whatsapp as required and email as optional', () => {
    render(<UnitEditDialog unit={buildUnit()} open onOpenChange={vi.fn()} />)
    const wa = screen.getByLabelText(/whatsapp/i)
    const email = screen.getByLabelText(/email/i)
    expect(wa).toHaveAttribute('name', 'mobile')
    expect(wa).toBeRequired()
    expect(email).toHaveAttribute('name', 'email')
    expect(email).toHaveAttribute('type', 'email')
    expect(email).not.toBeRequired()
  })

  it('pre-fills whatsapp (masked) and email when editing', () => {
    render(
      <UnitEditDialog
        unit={buildUnit({ mobile: '5511988887777', email: 'contato@x.com' })}
        open
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.getByLabelText(/whatsapp/i)).toHaveValue('(11) 98888-7777')
    expect(screen.getByLabelText(/email/i)).toHaveValue('contato@x.com')
  })

  it('leaves email empty when unit has none', () => {
    render(<UnitEditDialog unit={buildUnit({ email: null })} open onOpenChange={vi.fn()} />)
    expect(screen.getByLabelText(/email/i)).toHaveValue('')
  })
})

describe('UnitEditDialog — agenda config disclosure (appointment mode, PRD Identidade v2 / C3)', () => {
  it('does NOT render the agenda configs in fixed mode', () => {
    render(
      <UnitEditDialog
        unit={buildUnit({ agenda: { mode: 'fixed', businessHours: EMPTY_BUSINESS_HOURS } })}
        open
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.queryByText(/configurações de agenda/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/granularidade dos horários/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/cancelamento pelo cliente/i)).not.toBeInTheDocument()
  })

  it('does NOT render the agenda configs in always_open mode', () => {
    render(
      <UnitEditDialog
        unit={buildUnit({ agenda: { mode: 'always_open' } })}
        open
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.queryByText(/configurações de agenda/i)).not.toBeInTheDocument()
  })

  it('reveals the agenda configs (slot, cancellation, messages) in appointment mode', () => {
    render(
      <UnitEditDialog
        unit={buildUnit({
          agenda: {
            mode: 'appointment',
            businessHours: EMPTY_BUSINESS_HOURS,
            slotMinutes: 30,
            cancellationPolicy: { enabled: true, minNoticeMinutes: 90 },
            confirmationTemplates: {
              confirmation: 'Confirmado!',
              reminder: 'Lembrete!',
              cancellation: 'Cancelado!',
            },
          },
        })}
        open
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.getByText(/configurações de agenda/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/granularidade dos horários/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/cancelamento pelo cliente/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/antecedência mínima/i)).toHaveValue(90)
    expect(screen.getByLabelText(/confirmação/i)).toHaveValue('Confirmado!')
    expect(screen.getByLabelText(/lembrete/i)).toHaveValue('Lembrete!')
    expect(screen.getByLabelText(/^cancelamento$/i)).toHaveValue('Cancelado!')
  })
})

const SAVED_UNIT = buildUnit({
  address: {
    postalCode: '01310-100',
    state: 'SP',
    city: 'São Paulo',
    neighborhood: 'Bela Vista',
    street: 'Avenida Paulista',
    number: '123',
    complement: null,
  },
  agenda: { mode: 'always_open' },
})

describe('UnitEditDialog — save', () => {
  it('saves through updateUnit, confirms and closes', async () => {
    vi.mocked(updateUnit).mockResolvedValueOnce({ ok: true })
    const onOpenChange = vi.fn()
    render(<UnitEditDialog unit={SAVED_UNIT} open onOpenChange={onOpenChange} />)
    const save = screen.getByRole('button', { name: 'Salvar' })
    await waitFor(() => expect(save).toBeEnabled())
    await userEvent.click(save)
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(vi.mocked(updateUnit).mock.calls[0]?.[0]).toBe('u1')
  })

  it('shows the server error and stays open', async () => {
    vi.mocked(updateUnit).mockResolvedValueOnce({ ok: false, error: 'Slug em uso' })
    const onOpenChange = vi.fn()
    render(<UnitEditDialog unit={SAVED_UNIT} open onOpenChange={onOpenChange} />)
    const save = screen.getByRole('button', { name: 'Salvar' })
    await waitFor(() => expect(save).toBeEnabled())
    await userEvent.click(save)
    expect(await screen.findByText('Slug em uso')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
