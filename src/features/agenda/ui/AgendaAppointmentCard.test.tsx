import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AgendaAppointmentCard, type AppointmentDrag } from './AgendaAppointmentCard'

function setupCard(onOpen: () => void) {
  const drag: AppointmentDrag = {
    memberOperationId: 'mo-1',
    canDrop: () => true,
    onDrop: vi.fn(),
    serves: () => true,
    nameOf: () => 'Pro',
  }
  render(
    <AgendaAppointmentCard
      startMin={9 * 60}
      endMin={9 * 60 + 30}
      grid={{ startHour: 8, endHour: 20, minutePx: 1 }}
      slotMinutes={15}
      positioning={{ left: '0' }}
      className=""
      title="Cliente"
      onOpen={onOpen}
      drag={drag}
    >
      Cliente
    </AgendaAppointmentCard>,
  )
  return screen.getByRole('button', { name: 'Cliente' })
}

describe('AgendaAppointmentCard', () => {
  it('opens on a plain mouse click', () => {
    const onOpen = vi.fn()
    const card = setupCard(onOpen)
    fireEvent.pointerDown(card, { pointerType: 'mouse', button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(card, { pointerType: 'mouse' })
    fireEvent.click(card)
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('still opens on the next click after a drag that the browser ended without a click', () => {
    const onOpen = vi.fn()
    const card = setupCard(onOpen)
    fireEvent.pointerDown(card, { pointerType: 'mouse', button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(card, { pointerType: 'mouse', clientX: 10, clientY: 40 })
    fireEvent.pointerUp(card, { pointerType: 'mouse' })

    fireEvent.pointerDown(card, { pointerType: 'mouse', button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(card, { pointerType: 'mouse' })
    fireEvent.click(card)
    expect(onOpen).toHaveBeenCalledTimes(1)
  })
})
