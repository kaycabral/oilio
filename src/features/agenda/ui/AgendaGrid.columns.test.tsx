import type { HoursRange, MemberOperation } from '@/domain'
import { buildAppointment } from '@/shared/fixtures/domain-builders'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgendaGrid } from './AgendaGrid'

const TZ = 'America/Sao_Paulo'
const DAY = '2026-05-15'
const HOUR_PX = 64

function pro(id: string, name: string, catalogServiceIds: string[]): MemberOperation {
  return {
    id,
    orgId: 't1',
    userId: `u-${id}`,
    name,
    mobile: '5511900000000',
    email: null,
    taxIdentity: null,
    operationalStatus: 'operational',
    defaultCommission: null,
    unitIds: ['u1'],
    catalogServiceIds,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

const COLUMNS: Record<string, number> = { ana: 0, bia: 100, caio: 200 }

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const left = COLUMNS[this.getAttribute('data-agenda-column') ?? ''] ?? 0
    return DOMRect.fromRect({ x: left, y: 0, width: 100, height: 1000 })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function renderColumns(extra: { onMove?: () => void; onSelectSlot?: () => void }) {
  return render(
    <AgendaGrid
      memberOperations={[
        pro('ana', 'Ana', ['svc']),
        pro('bia', 'Bia', ['svc']),
        pro('caio', 'Caio', ['outro']),
      ]}
      appointments={[
        buildAppointment('a1', 't1', '2026-05-15T13:00:00.000Z', {
          memberOperationId: 'ana',
          startAt: '2026-05-15T13:00:00.000Z',
          endAt: '2026-05-15T13:30:00.000Z',
        }),
      ]}
      customersById={{}}
      servicesById={{}}
      date={DAY}
      timezone={TZ}
      slotMinutes={15}
      dayHours={[{ open: '09:00', close: '18:00' }] as HoursRange[]}
      hasBusinessHours
      blockSegments={[]}
      onSelectAppointment={() => {}}
      onMoveAppointment={extra.onMove}
      onSelectSlot={extra.onSelectSlot}
    />,
  )
}

describe('AgendaGrid — drag across professionals', () => {
  it('moves an appointment to the professional of the column it is dropped on', () => {
    const onMove = vi.fn()
    renderColumns({ onMove })
    const card = screen.getByTitle(/^10:00–10:30/)
    fireEvent.pointerDown(card, { pointerType: 'mouse', button: 0, clientX: 50, clientY: 300 })
    fireEvent.pointerMove(card, { pointerType: 'mouse', clientX: 150, clientY: 300 + HOUR_PX })
    expect(screen.getByText('11:00–11:30 · Bia')).toBeInTheDocument()
    fireEvent.pointerUp(card, { pointerType: 'mouse' })
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1' }), 'bia', 11 * 60)
  })

  it('refuses a professional who does not perform the service and snaps back', () => {
    const onMove = vi.fn()
    renderColumns({ onMove })
    const card = screen.getByTitle(/^10:00–10:30/)
    fireEvent.pointerDown(card, { pointerType: 'mouse', button: 0, clientX: 50, clientY: 300 })
    fireEvent.pointerMove(card, { pointerType: 'mouse', clientX: 250, clientY: 300 })
    expect(screen.getByText('Caio não faz este serviço')).toBeInTheDocument()
    expect(card.className).toContain('cursor-not-allowed')
    fireEvent.pointerUp(card, { pointerType: 'mouse' })
    expect(onMove).not.toHaveBeenCalled()
  })

  it('opens a new booking for the professional where the touch preview is released', async () => {
    const onSelectSlot = vi.fn()
    renderColumns({ onSelectSlot })
    const column = screen.getByRole('button', { name: 'Novo agendamento com Ana' })
    const y = ((11 * 60 - 6 * 60) * 16) / 15 + 2 + 24
    fireEvent.pointerDown(column, { pointerType: 'touch', clientX: 50, clientY: y })
    expect(await screen.findByText('11:00–11:30')).toBeInTheDocument()
    fireEvent.pointerMove(column, { pointerType: 'touch', clientX: 250, clientY: y })
    expect(screen.getByText('11:00–11:30 · Caio')).toBeInTheDocument()
    fireEvent.pointerUp(column, { pointerType: 'touch' })
    await waitFor(() =>
      expect(onSelectSlot).toHaveBeenCalledWith({ memberOperationId: 'caio', startTime: '11:00' }),
    )
  })
})
