import { type Appointment } from '@/domain'
import { buildAppointment } from '@/shared/fixtures/domain-builders'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSettledStatuses } from './use-settled-statuses'

const scheduled = buildAppointment('a1', 'org', '2026-12-04T17:00:00.000Z', {
  status: 'scheduled',
})
const other = buildAppointment('a2', 'org', '2026-12-04T18:00:00.000Z', { status: 'scheduled' })

function setup(initial: Appointment[]) {
  return renderHook(({ list }) => useSettledStatuses(list), { initialProps: { list: initial } })
}

describe('useSettledStatuses', () => {
  it('shows the confirmed status while the props are still stale', () => {
    const { result, rerender } = setup([scheduled, other])
    act(() => result.current.settle('a1', 'in_service'))
    expect(result.current.appointments.map((a) => a.status)).toEqual(['in_service', 'scheduled'])

    rerender({ list: [{ ...scheduled }, other] })
    expect(result.current.appointments[0]?.status).toBe('in_service')
  })

  it('lets the server take over once it reports the settled status', () => {
    const { result, rerender } = setup([scheduled])
    act(() => result.current.settle('a1', 'in_service'))
    rerender({ list: [{ ...scheduled, status: 'in_service' }] })
    rerender({ list: [{ ...scheduled, status: 'completed' }] })
    expect(result.current.appointments[0]?.status).toBe('completed')
  })

  it('passes the props through untouched when nothing is settled', () => {
    const list = [scheduled]
    const { result } = setup(list)
    expect(result.current.appointments).toBe(list)
  })
})
