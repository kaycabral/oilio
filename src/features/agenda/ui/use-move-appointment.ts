'use client'

import { type Appointment, fromOrgTime, minutesToHHmm, toOrgTime } from '@/domain'
import { rescheduleAppointmentFormAction } from '@/features/agenda/adapters/agenda.actions'
import { startTransition, useOptimistic } from 'react'
import { toast } from 'sonner'

type Move = { id: string; memberOperationId: string; startAt: string; endAt: string }

function movedTo(
  appointment: Appointment,
  to: { memberOperationId: string; date: string; startMin: number },
  timezone: string,
): Move {
  const { memberOperationId, date, startMin } = to
  const startAt = fromOrgTime(
    { date, hour: Math.floor(startMin / 60), minute: startMin % 60 },
    timezone,
  )
  const durationMs = Date.parse(appointment.endAt) - Date.parse(appointment.startAt)
  const endAt = new Date(Date.parse(startAt) + durationMs).toISOString()
  return { id: appointment.id, memberOperationId, startAt, endAt }
}

/** @remarks Drag-to-reschedule: moves the card at once (optimistic) to the new time and professional, persists through the same validation as the edit dialog and offers an undo; a refused move snaps back with the server's reason. */
export function useMoveAppointment(
  appointments: Appointment[],
  date: string,
  timezone: string,
  nameOf: (memberOperationId: string) => string,
) {
  const [shown, applyMove] = useOptimistic(appointments, (list, move: Move) =>
    list.map((a) => (a.id === move.id ? { ...a, ...move } : a)),
  )

  function move(
    appointment: Appointment,
    memberOperationId: string,
    startMin: number,
    undoable = true,
  ) {
    const original = toOrgTime(appointment.startAt, timezone)
    const originalMin = original.hour * 60 + original.minute
    const next = movedTo(appointment, { memberOperationId, date, startMin }, timezone)
    const formData = new FormData()
    formData.set('appointmentId', appointment.id)
    formData.set('memberOperationId', memberOperationId)
    formData.set('date', date)
    formData.set('startTime', minutesToHHmm(startMin))
    const switched = memberOperationId !== appointment.memberOperationId
    startTransition(async () => {
      applyMove(next)
      const res = await rescheduleAppointmentFormAction({ ok: false }, formData)
      if (!res.ok) {
        toast.error(res.error ?? 'Não foi possível mover o agendamento')
        return
      }
      if (!undoable) return
      const where = switched ? ` · ${nameOf(memberOperationId)}` : ''
      toast.success(`Agendamento movido para ${minutesToHHmm(startMin)}${where}`, {
        action: {
          label: 'Desfazer',
          onClick: () =>
            move({ ...appointment, ...next }, appointment.memberOperationId, originalMin, false),
        },
      })
    })
  }

  return { appointments: shown, move }
}
