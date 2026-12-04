import { buildAppointment } from '@/shared/fixtures/domain-builders'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMoveAppointment } from './use-move-appointment'

const reschedule = vi.hoisted(() => vi.fn(() => Promise.resolve({ ok: true })))
vi.mock('@/features/agenda/adapters/agenda.actions', () => ({
  rescheduleAppointmentFormAction: reschedule,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const appointment = buildAppointment('a1', 'org', '2026-12-04T17:00:00.000Z', {
  memberOperationId: 'm1',
  startAt: '2026-12-04T17:00:00.000Z',
  endAt: '2026-12-04T17:30:00.000Z',
})

const names: Record<string, string> = { m1: 'João', m2: 'Pedro' }

function setup() {
  return renderHook(() =>
    useMoveAppointment([appointment], '2026-12-04', 'America/Sao_Paulo', (id) => names[id] ?? ''),
  )
}

beforeEach(() => reschedule.mockClear())

describe('useMoveAppointment', () => {
  it('only proposes the move on drop, without saving', () => {
    const { result } = setup()
    act(() => result.current.move(appointment, 'm2', 15 * 60 + 30))
    expect(result.current.pending).toMatchObject({
      fromLabel: '14:00 · João',
      toLabel: '15:30 · Pedro',
    })
    expect(reschedule).not.toHaveBeenCalled()
  })

  it('discards the move on cancel', () => {
    const { result } = setup()
    act(() => result.current.move(appointment, 'm2', 15 * 60))
    act(() => result.current.cancel())
    expect(result.current.pending).toBeNull()
    expect(reschedule).not.toHaveBeenCalled()
  })

  it('saves once confirmed', async () => {
    const { result } = setup()
    act(() => result.current.move(appointment, 'm2', 15 * 60))
    act(() => result.current.confirm())
    await waitFor(() => expect(reschedule).toHaveBeenCalledTimes(1))
    expect(result.current.pending).toBeNull()
  })

  it('ignores a drop on the same slot', () => {
    const { result } = setup()
    act(() => result.current.move(appointment, 'm1', 14 * 60))
    expect(result.current.pending).toBeNull()
  })
})
