'use client'

import { type Appointment, fromOrgTime, minutesToHHmm, toOrgTime } from '@/domain'
import { rescheduleAppointmentFormAction } from '@/features/agenda/adapters/agenda.actions'
import { startTransition, useOptimistic, useState } from 'react'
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

export type PendingMove = {
  appointment: Appointment
  memberOperationId: string
  startMin: number
  fromLabel: string
  toLabel: string
}

/** @remarks Drag-to-reschedule: a drop only proposes the move; nothing changes until the user confirms it, then the card moves at once (optimistic) and persists through the same validation as the edit dialog. A refused move snaps back with the server's reason. */
export function useMoveAppointment(
  appointments: Appointment[],
  date: string,
  timezone: string,
  nameOf: (memberOperationId: string) => string,
) {
  const [shown, applyMove] = useOptimistic(appointments, (list, move: Move) =>
    list.map((a) => (a.id === move.id ? { ...a, ...move } : a)),
  )
  const [pending, setPending] = useState<PendingMove | null>(null)

  function propose(appointment: Appointment, memberOperationId: string, startMin: number) {
    const original = toOrgTime(appointment.startAt, timezone)
    const originalMin = original.hour * 60 + original.minute
    if (originalMin === startMin && memberOperationId === appointment.memberOperationId) return
    setPending({
      appointment,
      memberOperationId,
      startMin,
      fromLabel: `${minutesToHHmm(originalMin)} · ${nameOf(appointment.memberOperationId)}`,
      toLabel: `${minutesToHHmm(startMin)} · ${nameOf(memberOperationId)}`,
    })
  }

  function confirm() {
    if (!pending) return
    const { appointment, memberOperationId, startMin, toLabel } = pending
    setPending(null)
    const next = movedTo(appointment, { memberOperationId, date, startMin }, timezone)
    const formData = new FormData()
    formData.set('appointmentId', appointment.id)
    formData.set('memberOperationId', memberOperationId)
    formData.set('date', date)
    formData.set('startTime', minutesToHHmm(startMin))
    startTransition(async () => {
      applyMove(next)
      const res = await rescheduleAppointmentFormAction({ ok: false }, formData)
      if (!res.ok) {
        toast.error(res.error ?? 'Não foi possível mover o agendamento')
        return
      }
      toast.success(`Agendamento movido para ${toLabel}`)
    })
  }

  return { appointments: shown, move: propose, pending, confirm, cancel: () => setPending(null) }
}
