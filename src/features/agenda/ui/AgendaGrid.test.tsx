import type { HoursRange, MemberOperation } from '@/domain'
import { buildAppointment } from '@/shared/fixtures/domain-builders'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AgendaGrid } from './AgendaGrid'

const TZ = 'America/Sao_Paulo'
const DAY = '2026-05-15'

const PRO: MemberOperation = {
  id: 'pro-1',
  orgId: 't1',
  userId: 'u-pro1',
  name: 'Ana',
  mobile: '5511900000000',
  email: null,
  taxIdentity: null,
  operationalStatus: 'operational',
  defaultCommission: null,
  unitIds: ['u1'],
  catalogServiceIds: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function at(hhmm: string): string {
  return `2026-05-15T${hhmm}:00.000Z`
}

function renderGrid(appts: ReturnType<typeof buildAppointment>[]) {
  return render(
    <AgendaGrid
      memberOperations={[PRO]}
      appointments={appts}
      customersById={{}}
      servicesById={{}}
      date={DAY}
      timezone={TZ}
      slotMinutes={15}
      dayHours={[{ open: '09:00', close: '18:00' }] as HoursRange[]}
      hasBusinessHours
      blockSegments={[]}
      onSelectAppointment={() => {}}
    />,
  )
}

describe('AgendaGrid — horizontal split for overlapping appointments (#1312)', () => {
  it('renders a lone appointment at full column width', () => {
    renderGrid([
      buildAppointment('a1', 't1', at('13:00'), {
        memberOperationId: 'pro-1',
        startAt: at('13:00'),
        endAt: at('13:30'),
      }),
    ])
    const card = screen.getByRole('button')
    expect(card.style.left).toBe('0.25rem')
    expect(card.style.right).toBe('0.25rem')
    expect(card.style.width).toBe('')
  })

  it('splits a scheduled + cancelled pair sharing a slot into two lanes', () => {
    renderGrid([
      buildAppointment('active', 't1', at('13:00'), {
        memberOperationId: 'pro-1',
        startAt: at('13:00'),
        endAt: at('14:00'),
        status: 'scheduled',
      }),
      buildAppointment('cancelled', 't1', at('13:00'), {
        memberOperationId: 'pro-1',
        startAt: at('13:00'),
        endAt: at('14:00'),
        status: 'cancelled',
      }),
    ])
    const cards = screen.getAllByRole('button')
    expect(cards).toHaveLength(2)
    for (const c of cards) expect(c.style.width).toBe('calc(50% - 0.5rem)')
    const lefts = cards.map((c) => c.style.left).sort()
    expect(lefts[0]).toBe('calc(0% + 0.25rem)')
    expect(lefts[1]).toBe('calc(50% + 0.25rem)')
  })

  it('keeps the cancelled card visually marked (dimmed + struck) without blocking', () => {
    renderGrid([
      buildAppointment('active', 't1', at('13:00'), {
        memberOperationId: 'pro-1',
        startAt: at('13:00'),
        endAt: at('14:00'),
        status: 'scheduled',
      }),
      buildAppointment('cancelled', 't1', at('13:00'), {
        memberOperationId: 'pro-1',
        startAt: at('13:00'),
        endAt: at('14:00'),
        status: 'cancelled',
      }),
    ])
    const struck = screen.getAllByRole('button').filter((c) => c.className.includes('line-through'))
    expect(struck).toHaveLength(1)
    expect(struck[0]?.className).toContain('opacity-60')
  })

  it('does not split appointments that do not overlap in time', () => {
    renderGrid([
      buildAppointment('a', 't1', at('13:00'), {
        memberOperationId: 'pro-1',
        startAt: at('13:00'),
        endAt: at('13:30'),
      }),
      buildAppointment('b', 't1', at('14:00'), {
        memberOperationId: 'pro-1',
        startAt: at('14:00'),
        endAt: at('14:30'),
      }),
    ])
    for (const c of screen.getAllByRole('button')) {
      expect(c.style.width).toBe('')
      expect(c.style.left).toBe('0.25rem')
    }
  })
})

describe('AgendaGrid — current time line', () => {
  function renderOn(date: string) {
    return render(
      <AgendaGrid
        memberOperations={[PRO]}
        appointments={[]}
        customersById={{}}
        servicesById={{}}
        date={date}
        timezone={TZ}
        slotMinutes={15}
        dayHours={[{ open: '09:00', close: '18:00' }] as HoursRange[]}
        hasBusinessHours
        blockSegments={[]}
      />,
    )
  }

  it('marks the current time on today', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-05-15T13:30:00.000Z'))
    renderOn(DAY)
    const line = screen.getByRole('separator', { name: 'Agora, 10:30' })
    expect(line.style.top).toBe(`${((10 * 60 + 30 - 6 * 60) * 16) / 15 - 1}px`)
    vi.useRealTimers()
  })

  it('shows no line on another day', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-05-16T13:30:00.000Z'))
    renderOn(DAY)
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
    vi.useRealTimers()
  })
})

describe('AgendaGrid — tap a free slot to book', () => {
  type Slot = { memberOperationId: string; startTime: string }
  function renderSlots(onSelectSlot: (slot: Slot) => void) {
    return render(
      <AgendaGrid
        memberOperations={[PRO]}
        appointments={[]}
        customersById={{}}
        servicesById={{}}
        date={DAY}
        timezone={TZ}
        slotMinutes={15}
        dayHours={[{ open: '09:00', close: '18:00' }] as HoursRange[]}
        hasBusinessHours
        blockSegments={[
          { blockId: 'b1', memberOperationId: null, reason: 'Almoço', startMin: 720, endMin: 780 },
        ]}
        onSelectSlot={onSelectSlot}
      />,
    )
  }
  const yOf = (minutesFromSix: number) => (minutesFromSix * 16) / 15 + 2
  const fingerAt = (minutesFromSix: number) => yOf(minutesFromSix) + 24
  const column = () => screen.getByRole('button', { name: 'Novo agendamento com Ana' })

  it('previews a 30-minute block on the clicked slot, then opens it', async () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), { pointerType: 'mouse', clientY: yOf(4 * 60 + 20) })
    fireEvent.click(column(), { detail: 1, clientY: yOf(4 * 60 + 20) })
    expect(screen.getByText('10:15–10:45')).toBeInTheDocument()
    expect(onSelectSlot).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(onSelectSlot).toHaveBeenCalledWith({ memberOperationId: 'pro-1', startTime: '10:15' }),
    )
  })

  it('books on touch only after a long press, showing the preview first', async () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), {
      pointerType: 'touch',
      clientX: 50,
      clientY: fingerAt(5 * 60),
    })
    fireEvent.pointerUp(column(), { pointerType: 'touch' })
    fireEvent.click(column(), { detail: 1, clientY: fingerAt(5 * 60) })
    await new Promise((r) => setTimeout(r, 800))
    expect(onSelectSlot).not.toHaveBeenCalled()

    fireEvent.pointerDown(column(), {
      pointerType: 'touch',
      clientX: 50,
      clientY: fingerAt(5 * 60),
    })
    expect(await screen.findByText('11:00–11:30')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 600))
    expect(onSelectSlot).not.toHaveBeenCalled()
    fireEvent.pointerUp(column(), { pointerType: 'touch' })
    await waitFor(() =>
      expect(onSelectSlot).toHaveBeenCalledWith({ memberOperationId: 'pro-1', startTime: '11:00' }),
    )
  })

  it('moves the touch preview while dragging and books where the finger lifts', async () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), {
      pointerType: 'touch',
      clientX: 50,
      clientY: fingerAt(5 * 60),
    })
    expect(await screen.findByText('11:00–11:30')).toBeInTheDocument()
    fireEvent.pointerMove(column(), {
      pointerType: 'touch',
      clientX: 50,
      clientY: fingerAt(4 * 60),
    })
    expect(screen.getByText('10:00–10:30')).toBeInTheDocument()
    fireEvent.pointerMove(column(), {
      pointerType: 'touch',
      clientX: 50,
      clientY: fingerAt(6 * 60 + 15),
    })
    expect(screen.getByText('10:00–10:30')).toBeInTheDocument()
    fireEvent.pointerUp(column(), { pointerType: 'touch' })
    await waitFor(() =>
      expect(onSelectSlot).toHaveBeenCalledWith({ memberOperationId: 'pro-1', startTime: '10:00' }),
    )
  })

  it('cancels the long press when the finger moves to scroll', async () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), {
      pointerType: 'touch',
      clientX: 50,
      clientY: fingerAt(5 * 60),
    })
    fireEvent.pointerMove(column(), {
      pointerType: 'touch',
      clientX: 50,
      clientY: fingerAt(5 * 60) + 40,
    })
    await new Promise((r) => setTimeout(r, 800))
    expect(onSelectSlot).not.toHaveBeenCalled()
    expect(screen.queryByText(/11:00–/)).not.toBeInTheDocument()
  })

  it('ignores taps outside business hours and on blocks', () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.click(column(), { detail: 1, clientY: yOf(60) })
    fireEvent.click(column(), { detail: 1, clientY: yOf(6 * 60 + 30) })
    expect(onSelectSlot).not.toHaveBeenCalled()
  })

  it('ignores a slot of today that already passed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-05-15T14:00:00.000Z'))
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.click(column(), { detail: 1, clientY: yOf(4 * 60) })
    expect(screen.queryByText(/10:00–/)).not.toBeInTheDocument()
    fireEvent.click(column(), { detail: 1, clientY: yOf(5 * 60) })
    await waitFor(() =>
      expect(onSelectSlot).toHaveBeenCalledWith({ memberOperationId: 'pro-1', startTime: '11:00' }),
    )
    expect(onSelectSlot).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('opens the professional without a time from the keyboard', () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.click(column(), { detail: 0 })
    expect(onSelectSlot).toHaveBeenCalledWith({ memberOperationId: 'pro-1', startTime: '' })
  })
})

describe('AgendaGrid — drag an appointment to reschedule', () => {
  const HOUR_PX = 64
  function renderDrag(status: 'scheduled' | 'completed' = 'scheduled') {
    const onMove = vi.fn()
    const onOpen = vi.fn()
    render(
      <AgendaGrid
        memberOperations={[PRO]}
        appointments={[
          buildAppointment('a1', 't1', at('13:00'), {
            memberOperationId: 'pro-1',
            startAt: at('13:00'),
            endAt: at('13:30'),
            status,
          }),
        ]}
        customersById={{}}
        servicesById={{}}
        date={DAY}
        timezone={TZ}
        slotMinutes={15}
        dayHours={[{ open: '09:00', close: '18:00' }] as HoursRange[]}
        hasBusinessHours
        blockSegments={[
          { blockId: 'b1', memberOperationId: null, reason: 'Almoço', startMin: 720, endMin: 780 },
        ]}
        onSelectAppointment={onOpen}
        onMoveAppointment={onMove}
      />,
    )
    return { onMove, onOpen, card: () => screen.getByTitle(/^10:00–10:30/) }
  }

  it('moves with the mouse and does not open the dialog on release', () => {
    const { onMove, onOpen, card } = renderDrag()
    expect(card().className).toContain('cursor-grab')
    fireEvent.pointerDown(card(), { pointerType: 'mouse', button: 0, clientY: 100 })
    fireEvent.pointerMove(card(), { pointerType: 'mouse', clientY: 100 + HOUR_PX })
    expect(screen.getByText('11:00–11:30')).toBeInTheDocument()
    fireEvent.pointerUp(card(), { pointerType: 'mouse' })
    fireEvent.click(card())
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1' }), 'pro-1', 11 * 60)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('keeps the card off blocks and closed hours', () => {
    const { onMove, card } = renderDrag()
    fireEvent.pointerDown(card(), { pointerType: 'mouse', button: 0, clientY: 100 })
    fireEvent.pointerMove(card(), { pointerType: 'mouse', clientY: 100 + HOUR_PX })
    fireEvent.pointerMove(card(), { pointerType: 'mouse', clientY: 100 + 2 * HOUR_PX })
    fireEvent.pointerMove(card(), { pointerType: 'mouse', clientY: 100 - 2 * HOUR_PX })
    fireEvent.pointerUp(card(), { pointerType: 'mouse' })
    expect(onMove).toHaveBeenCalledWith(expect.anything(), 'pro-1', 11 * 60)
  })

  it('opens the dialog on a plain click', () => {
    const { onMove, onOpen, card } = renderDrag()
    fireEvent.pointerDown(card(), { pointerType: 'mouse', button: 0, clientY: 100 })
    fireEvent.pointerUp(card(), { pointerType: 'mouse' })
    fireEvent.click(card())
    expect(onOpen).toHaveBeenCalled()
    expect(onMove).not.toHaveBeenCalled()
  })

  it('needs a long press before dragging on touch', async () => {
    const { onMove, card } = renderDrag()
    fireEvent.pointerDown(card(), { pointerType: 'touch', button: 0, clientX: 10, clientY: 100 })
    fireEvent.pointerMove(card(), { pointerType: 'touch', clientX: 10, clientY: 100 + HOUR_PX })
    fireEvent.pointerUp(card(), { pointerType: 'touch' })
    expect(onMove).not.toHaveBeenCalled()

    fireEvent.pointerDown(card(), { pointerType: 'touch', button: 0, clientX: 10, clientY: 100 })
    await new Promise((r) => setTimeout(r, 450))
    fireEvent.pointerMove(card(), { pointerType: 'touch', clientX: 10, clientY: 100 - HOUR_PX })
    fireEvent.pointerUp(card(), { pointerType: 'touch' })
    expect(onMove).toHaveBeenCalledWith(expect.anything(), 'pro-1', 9 * 60)
  })

  it('does not drag a finished appointment', () => {
    const { onMove, card } = renderDrag('completed')
    expect(card().className).not.toContain('cursor-grab')
    fireEvent.pointerDown(card(), { pointerType: 'mouse', button: 0, clientY: 100 })
    fireEvent.pointerMove(card(), { pointerType: 'mouse', clientY: 100 + HOUR_PX })
    fireEvent.pointerUp(card(), { pointerType: 'mouse' })
    expect(onMove).not.toHaveBeenCalled()
  })
})
