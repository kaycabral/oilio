import type { BlockSegment, HoursRange, MemberOperation } from '@/domain'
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

describe('AgendaGrid — click and drag a range to book', () => {
  type Slot = { memberOperationId: string; startTime: string; endTime?: string }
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
  const mouse = (minutesFromSix: number) => ({
    pointerType: 'mouse',
    button: 0,
    clientY: yOf(minutesFromSix),
  })
  const touch = (minutesFromSix: number, extraPx = 0) => ({
    pointerType: 'touch',
    clientX: 50,
    clientY: fingerAt(minutesFromSix) + extraPx,
  })

  it('a mouse click books the default length from the clicked slot', () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), mouse(4 * 60 + 20))
    expect(screen.getByText('10:15–10:45')).toBeInTheDocument()
    fireEvent.pointerUp(column(), mouse(4 * 60 + 20))
    expect(onSelectSlot).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '10:15',
      endTime: '10:45',
    })
  })

  it('dragging the mouse sets start and end, whatever the service', () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), mouse(4 * 60 + 20))
    fireEvent.pointerMove(column(), mouse(5 * 60 + 5))
    expect(screen.getByText('10:15–11:15')).toBeInTheDocument()
    fireEvent.pointerUp(column(), mouse(5 * 60 + 5))
    expect(onSelectSlot).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '10:15',
      endTime: '11:15',
    })
  })

  it('dragging upward books from the pointer down to the anchor', () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), mouse(5 * 60))
    fireEvent.pointerMove(column(), mouse(4 * 60))
    fireEvent.pointerUp(column(), mouse(4 * 60))
    expect(onSelectSlot).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '10:00',
      endTime: '11:15',
    })
  })

  it('stops the range at a block', () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), mouse(5 * 60))
    fireEvent.pointerMove(column(), mouse(7 * 60 + 30))
    fireEvent.pointerUp(column(), mouse(7 * 60 + 30))
    expect(onSelectSlot).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '11:00',
      endTime: '12:00',
    })
  })

  it('on touch, a quick tap does nothing so the agenda can scroll', async () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), touch(5 * 60))
    fireEvent.pointerUp(column(), touch(5 * 60))
    await new Promise((r) => setTimeout(r, 400))
    expect(onSelectSlot).not.toHaveBeenCalled()
  })

  it('on touch, press, drag and lift books the range', async () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), touch(5 * 60))
    expect(await screen.findByText('11:00–11:30')).toBeInTheDocument()
    fireEvent.pointerMove(column(), touch(5 * 60 + 45))
    expect(screen.getByText('11:00–12:00')).toBeInTheDocument()
    fireEvent.pointerUp(column(), touch(5 * 60 + 45))
    expect(onSelectSlot).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '11:00',
      endTime: '12:00',
    })
  })

  it('on touch, moving before the hold scrolls instead of selecting', async () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), touch(5 * 60))
    fireEvent.pointerMove(column(), touch(5 * 60, 40))
    await new Promise((r) => setTimeout(r, 400))
    fireEvent.pointerUp(column(), touch(5 * 60, 40))
    expect(onSelectSlot).not.toHaveBeenCalled()
    expect(screen.queryByText(/11:00–/)).not.toBeInTheDocument()
  })

  it('ignores presses outside business hours and on blocks', () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), mouse(60))
    fireEvent.pointerUp(column(), mouse(60))
    fireEvent.pointerDown(column(), mouse(6 * 60 + 30))
    fireEvent.pointerUp(column(), mouse(6 * 60 + 30))
    expect(onSelectSlot).not.toHaveBeenCalled()
  })

  it('ignores a slot of today that already passed', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-05-15T14:00:00.000Z'))
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.pointerDown(column(), mouse(4 * 60))
    fireEvent.pointerUp(column(), mouse(4 * 60))
    expect(onSelectSlot).not.toHaveBeenCalled()
    fireEvent.pointerDown(column(), mouse(5 * 60))
    fireEvent.pointerUp(column(), mouse(5 * 60))
    expect(onSelectSlot).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '11:00',
      endTime: '11:30',
    })
    vi.useRealTimers()
  })

  it('opens the professional without a time from the keyboard', () => {
    const onSelectSlot = vi.fn()
    renderSlots(onSelectSlot)
    fireEvent.click(column(), { detail: 0 })
    expect(onSelectSlot).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '',
      endTime: undefined,
    })
  })
})

describe('AgendaGrid — book or block the released range', () => {
  const yOf = (minutesFromSix: number) => (minutesFromSix * 16) / 15 + 2
  const mouse = (minutesFromSix: number) => ({
    pointerType: 'mouse',
    button: 0,
    clientY: yOf(minutesFromSix),
  })
  function renderMenu(blockSegments: BlockSegment[] = []) {
    const onSelectSlot = vi.fn()
    const onBlockRange = vi.fn(() => Promise.resolve(true))
    const onSelectBlock = vi.fn()
    render(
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
        blockSegments={blockSegments}
        onSelectSlot={onSelectSlot}
        onBlockRange={onBlockRange}
        onSelectBlock={onSelectBlock}
      />,
    )
    const column = screen.getByRole('button', { name: 'Novo agendamento com Ana' })
    fireEvent.pointerDown(column, mouse(4 * 60))
    fireEvent.pointerMove(column, mouse(5 * 60 + 15))
    fireEvent.pointerUp(column, mouse(5 * 60 + 15))
    return { onSelectSlot, onBlockRange, onSelectBlock }
  }

  it('asks what to do with the range once released', () => {
    const { onSelectSlot } = renderMenu()
    expect(screen.getByRole('menu', { name: /o que fazer/i })).toBeInTheDocument()
    expect(screen.getByText('10:00–11:30')).toBeInTheDocument()
    expect(onSelectSlot).not.toHaveBeenCalled()
  })

  it('"Agendar" opens the booking with the range', () => {
    const { onSelectSlot } = renderMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /agendar/i }))
    expect(onSelectSlot).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '10:00',
      endTime: '11:30',
    })
  })

  it('"Bloquear" blocks the range in one tap and closes the menu', async () => {
    const { onBlockRange, onSelectSlot } = renderMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /bloquear/i }))
    expect(onBlockRange).toHaveBeenCalledWith({
      memberOperationId: 'pro-1',
      startTime: '10:00',
      endTime: '11:30',
    })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(onSelectSlot).not.toHaveBeenCalled()
  })

  it('Escape dismisses the menu', () => {
    renderMenu()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('opens the actions of a one-off block of the professional, not of a recurring one', () => {
    const { onSelectBlock } = renderMenu([
      {
        blockId: 'q1',
        kind: 'one_off',
        memberOperationId: 'pro-1',
        reason: '',
        startMin: 15 * 60,
        endMin: 15 * 60 + 45,
      },
      {
        blockId: 'r1',
        kind: 'recurring',
        memberOperationId: 'pro-1',
        reason: 'Almoço',
        startMin: 12 * 60,
        endMin: 13 * 60,
      },
    ])
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Bloqueio: Bloqueado' }))
    expect(onSelectBlock).toHaveBeenCalledWith({
      blockId: 'q1',
      memberOperationId: 'pro-1',
      reason: '',
      startTime: '15:00',
      endTime: '15:45',
    })
    expect(screen.queryByRole('button', { name: 'Bloqueio: Almoço' })).not.toBeInTheDocument()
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
