import type { Appointment, AppointmentActorRole } from '@/domain'
import { computeNoticeMinutes } from '@/domain'

export type TransitionDecision<T> = { ok: true; value: T } | { ok: false; error: string }

export type CancellationFacts = {
  cancelledBy: AppointmentActorRole
  cancelledAt: string
  noticeMinutes: number
}

export function decideCancel(
  existing: Pick<Appointment, 'status' | 'startAt'>,
  actor: AppointmentActorRole,
  nowIso: string,
): TransitionDecision<CancellationFacts> {
  if (existing.status === 'cancelled') {
    return { ok: false, error: 'Agendamento já está cancelado' }
  }
  if (existing.status === 'in_service' || existing.status === 'completed') {
    return { ok: false, error: 'Atendimento já iniciado não pode ser cancelado' }
  }
  return {
    ok: true,
    value: {
      cancelledBy: actor,
      cancelledAt: nowIso,
      noticeMinutes: computeNoticeMinutes(existing.startAt, nowIso),
    },
  }
}

export function decideNoShow(
  existing: Pick<Appointment, 'status' | 'startAt'>,
  now: Date,
): TransitionDecision<null> {
  if (now.getTime() < new Date(existing.startAt).getTime()) {
    return { ok: false, error: 'Só é possível marcar não compareceu após o horário marcado' }
  }
  if (existing.status === 'no_show') {
    return { ok: false, error: 'Agendamento já está marcado como não compareceu' }
  }
  if (existing.status === 'cancelled') {
    return { ok: false, error: 'Agendamento cancelado não pode virar não compareceu' }
  }
  if (existing.status === 'in_service' || existing.status === 'completed') {
    return { ok: false, error: 'Cliente já foi atendido' }
  }
  return { ok: true, value: null }
}

export function decideUnmarkNoShow(
  existing: Pick<Appointment, 'status'>,
): TransitionDecision<null> {
  if (existing.status !== 'no_show') {
    return { ok: false, error: 'Agendamento não está marcado como não compareceu' }
  }
  return { ok: true, value: null }
}

export function decideStartService(
  existing: Pick<Appointment, 'status'>,
): TransitionDecision<null> {
  if (existing.status !== 'scheduled') {
    return { ok: false, error: 'Só um agendamento ainda não iniciado pode começar o atendimento' }
  }
  return { ok: true, value: null }
}

export function decideFinishService(
  existing: Pick<Appointment, 'status'>,
): TransitionDecision<null> {
  if (existing.status !== 'scheduled' && existing.status !== 'in_service') {
    return { ok: false, error: 'Este atendimento não pode ser finalizado' }
  }
  return { ok: true, value: null }
}

export const EXTEND_STEP_MINUTES = 15

export function decideExtendService(
  existing: Pick<Appointment, 'status'>,
): TransitionDecision<{ minutes: number }> {
  if (existing.status !== 'in_service') {
    return { ok: false, error: 'Só um atendimento em andamento pode ser estendido' }
  }
  return { ok: true, value: { minutes: EXTEND_STEP_MINUTES } }
}
