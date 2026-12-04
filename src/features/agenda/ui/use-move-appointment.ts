'use client'

import { type Appointment, fromOrgTime, minutesToHHmm, toOrgTime } from '@/domain'
import { rescheduleAppointmentFormAction } from '@/features/agenda/adapters/agenda.actions'
import { startTransition, useOptimistic } from 'react'
import { toast } from 'sonner'

type Move = { id: string; startAt: string; endAt: string }

function movedTo(appointment: Appointment, date: string, startMin: number, timezone: string): Move {
  const startAt = fromOrgTime(
    { date, hour: Math.floor(startMin / 60), minute: startMin % 60 },
    timezone,
  )
  const durationMs = Date.parse(appointment.endAt) - Date.parse(appointment.startAt)
  const endAt = new Date(Date.parse(startAt) + durationMs).toISOString()
  return { id: appointment.id, startAt, endAt }
}

/** @remarks Drag-to-reschedule: moves the card at once (optimistic), persists through the same validation as the edit dialog and offers an undo; a refused move snaps back with the server's reason. */
export function useMoveAppointment(appointments: Appointment[], date: string, timezone: string) {
  const [shown, applyMove] = useOptimistic(appointments, (list, move: Move) =>
    list.map((a) => (a.id === move.id ? { ...a, startAt: move.startAt, endAt: move.endAt } : a)),
  )

  function move(appointment: Appointment, startMin: number, undoable = true) {
    const original = toOrgTime(appointment.startAt, timezone)
    const originalMin = original.hour * 60 + original.minute
    const next = movedTo(appointment, date, startMin, timezone)
    const formData = new FormData()
    formData.set('appointmentId', appointment.id)
    formData.set('date', date)
    formData.set('startTime', minutesToHHmm(startMin))
    startTransition(async () => {
      applyMove(next)
      const res = await rescheduleAppointmentFormAction({ ok: false }, formData)
      if (!res.ok) {
        toast.error(res.error ?? 'Não foi possível mover o agendamento')
        return
      }
      if (!undoable) return
      toast.success(`Agendamento movido para ${minutesToHHmm(startMin)}`, {
        action: {
          label: 'Desfazer',
          onClick: () => move({ ...appointment, ...next }, originalMin, false),
        },
      })
    })
  }

  return { appointments: shown, move }
}
