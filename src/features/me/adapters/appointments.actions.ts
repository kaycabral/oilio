'use server'

import {
  type Appointment,
  type AppointmentForOverlap,
  canCustomerCancelAppointment,
  fromOrgTime,
  getOrgDayBoundsUtc,
  normalizeCancellationPolicy,
} from '@/domain'
import { validateAppointmentWrite } from '@/features/agenda/adapters/validate-appointment-write'
import {
  loadOwnAppointmentContext,
  ownAppointmentUnit,
} from '@/features/me/adapters/own-appointment-context'
import { formatNoticeWindow } from '@/features/me/core/cancel-notice'
import { blockedIntervalsForDay } from '@/features/me/core/reschedule-blocks'
import { listPublicBlocks, listPublicBusy } from '@/features/self-book/adapters/public-booking'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow } from '@/shared/db/mappers/appointment'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { track } from '@/shared/lib/track'

async function loadAppointmentById(
  orgId: string,
  appointmentId: string,
): Promise<Appointment | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', appointmentId)
      .maybeSingle(),
  )
  return row ? appointmentFromRow(row) : null
}

const SLOT_UNAVAILABLE = 'Esse horário não está disponível. Escolha outro.'

type OwnAppointmentChange =
  | { kind: 'cancel'; orgId: string; appointmentId: string }
  | { kind: 'reschedule'; orgId: string; appointmentId: string; startAt: string }

/** @remarks The customer changes their own appointment only through these RPCs (#426). */
async function saveOwnAppointment(
  change: OwnAppointmentChange,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const db = await sessionDb()
    const result =
      change.kind === 'cancel'
        ? await db.rpc('cancel_own_appointment', {
            p_org_id: change.orgId,
            p_appointment_id: change.appointmentId,
          })
        : await db.rpc('reschedule_own_appointment', {
            p_org_id: change.orgId,
            p_appointment_id: change.appointmentId,
            p_start_at: change.startAt,
          })
    if (result.error?.message === 'slot_unavailable') return { ok: false, error: SLOT_UNAVAILABLE }
    const changed = must(result)
    if (!changed) {
      return { ok: false, error: 'Este agendamento acabou de mudar. Atualize a página.' }
    }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

export type SelfCancelResult = { ok: true } | { ok: false; error: string }

async function readLiveUnitCancellationPolicy(appointmentId: string): Promise<unknown> {
  const context = await loadOwnAppointmentContext(appointmentId)
  const unit = context ? ownAppointmentUnit(context) : null
  if (unit && unit.agenda.mode === 'appointment') {
    return unit.agenda.cancellationPolicy
  }
  return undefined
}

export async function cancelOwnAppointment(input: {
  orgId: string
  appointmentId: string
}): Promise<SelfCancelResult> {
  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Sessão expirada — entre de novo.' }

  const appointment = await loadAppointmentById(input.orgId, input.appointmentId)
  if (!appointment) return { ok: false, error: 'Agendamento não encontrado.' }
  if (appointment.customerUserId !== session.uid) {
    return { ok: false, error: 'Agendamento não encontrado.' }
  }

  const policy = appointment.cancellationPolicySnapshot
    ? normalizeCancellationPolicy(appointment.cancellationPolicySnapshot)
    : normalizeCancellationPolicy(await readLiveUnitCancellationPolicy(appointment.id))

  const check = canCustomerCancelAppointment(appointment, policy)
  if (!check.ok) {
    switch (check.reason) {
      case 'already_cancelled':
        return { ok: false, error: 'Esse agendamento já foi cancelado.' }
      case 'already_completed':
        return { ok: false, error: 'Esse agendamento já foi concluído.' }
      case 'already_in_service':
        return { ok: false, error: 'Esse agendamento já está em atendimento.' }
      case 'already_no_show':
        return { ok: false, error: 'Esse agendamento foi marcado como falta.' }
      case 'past':
        return { ok: false, error: 'Esse horário já passou.' }
      case 'outside_window':
        return {
          ok: false,
          error: `Cancele com pelo menos ${formatNoticeWindow(check.requiredMinutes ?? 0)} de antecedência.`,
        }
    }
  }

  const cancelled = await saveOwnAppointment({
    kind: 'cancel',
    orgId: input.orgId,
    appointmentId: appointment.id,
  })
  if (!cancelled.ok) return { ok: false, error: cancelled.error }

  return { ok: true }
}

export type SelfRescheduleResult = { ok: true } | { ok: false; error: string }

const TIME_RE = /^\d{2}:\d{2}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export type OwnRescheduleBusyResult =
  { ok: true; busy: AppointmentForOverlap[] } | { ok: false; error: string }

export async function loadOwnRescheduleBusy(input: {
  orgId: string
  appointmentId: string
  date: string
}): Promise<OwnRescheduleBusyResult> {
  if (!DATE_RE.test(input.date)) return { ok: false, error: 'Data inválida.' }

  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Sessão expirada — entre de novo.' }

  const appointment = await loadAppointmentById(input.orgId, input.appointmentId)
  if (!appointment || appointment.customerUserId !== session.uid) {
    return { ok: false, error: 'Agendamento não encontrado.' }
  }

  const context = await loadOwnAppointmentContext(appointment.id)
  const unit = context ? ownAppointmentUnit(context) : null
  if (!context || !unit) return { ok: false, error: 'Unidade não encontrada.' }

  const { startUtc, endUtc } = getOrgDayBoundsUtc(input.date, unit.timezone)
  const [appointments, blocks] = await Promise.all([
    listPublicBusy(input.orgId, unit.id, { startUtc, endUtc }),
    listPublicBlocks(input.orgId, unit.id),
  ])
  const busy = appointments.filter(
    (a) =>
      a.memberOperationId === appointment.memberOperationId &&
      !(a.startAt === appointment.startAt && a.endAt === appointment.endAt),
  )
  const blocked = blockedIntervalsForDay({
    blocks,
    memberOperationId: appointment.memberOperationId,
    date: input.date,
    timezone: unit.timezone,
  })
  return {
    ok: true,
    busy: [
      ...busy.map((a) => ({
        id: a.id,
        memberOperationId: a.memberOperationId,
        startAt: a.startAt,
        endAt: a.endAt,
        status: a.status,
      })),
      ...blocked,
    ],
  }
}

export async function rescheduleOwnAppointment(input: {
  orgId: string
  appointmentId: string
  date: string
  startTime: string
}): Promise<SelfRescheduleResult> {
  if (!DATE_RE.test(input.date)) return { ok: false, error: 'Data inválida.' }
  if (!TIME_RE.test(input.startTime)) return { ok: false, error: 'Horário inválido.' }

  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Sessão expirada — entre de novo.' }

  const appointment = await loadAppointmentById(input.orgId, input.appointmentId)
  if (!appointment) return { ok: false, error: 'Agendamento não encontrado.' }
  if (appointment.customerUserId !== session.uid) {
    return { ok: false, error: 'Agendamento não encontrado.' }
  }

  const policy = appointment.cancellationPolicySnapshot
    ? normalizeCancellationPolicy(appointment.cancellationPolicySnapshot)
    : normalizeCancellationPolicy(await readLiveUnitCancellationPolicy(appointment.id))
  const check = canCustomerCancelAppointment(appointment, policy)
  if (!check.ok) {
    switch (check.reason) {
      case 'already_cancelled':
        return { ok: false, error: 'Esse agendamento já foi cancelado.' }
      case 'already_completed':
        return { ok: false, error: 'Esse agendamento já foi concluído.' }
      case 'already_in_service':
        return { ok: false, error: 'Esse agendamento já está em atendimento.' }
      case 'already_no_show':
        return { ok: false, error: 'Esse agendamento foi marcado como falta.' }
      case 'past':
        return { ok: false, error: 'Esse horário já passou.' }
      case 'outside_window':
        return {
          ok: false,
          error: `Reagende com pelo menos ${formatNoticeWindow(check.requiredMinutes ?? 0)} de antecedência.`,
        }
    }
  }

  const context = await loadOwnAppointmentContext(appointment.id)
  const unit = context ? ownAppointmentUnit(context) : null
  if (!context || !unit) return { ok: false, error: 'Unidade não encontrada.' }

  const [hh, mm] = input.startTime.split(':').map(Number)
  const newStartAt = fromOrgTime(
    { date: input.date, hour: hh ?? 0, minute: mm ?? 0 },
    unit.timezone,
  )
  const newEndAt = new Date(
    new Date(newStartAt).getTime() + appointment.serviceDurationMinutesSnapshot * 60_000,
  ).toISOString()

  if (context.service_name === null) return { ok: false, error: 'Serviço não encontrado' }
  if (!context.service_active) return { ok: false, error: 'Serviço inativo' }
  const serviceCategoryId = context.service_category_id

  const validation = await validateAppointmentWrite({
    orgId: input.orgId,
    unit,
    userId: session.uid,
    surface: 'self_book',
    parsed: {
      unitId: appointment.unitId,
      memberOperationId: appointment.memberOperationId,
      serviceId: appointment.serviceId,
      date: input.date,
      startTime: input.startTime,
    },
    startAt: newStartAt,
    endAt: newEndAt,
    customerId: appointment.customerId,
    serviceCategoryId,
    excludeAppointmentId: appointment.id,
  })
  if (!validation.ok) return { ok: false, error: validation.error }

  const moved = await saveOwnAppointment({
    kind: 'reschedule',
    orgId: input.orgId,
    appointmentId: appointment.id,
    startAt: newStartAt,
  })
  if (!moved.ok) return { ok: false, error: moved.error }

  track('appointment_rescheduled_self_service', {
    org_id: input.orgId,
    user_id: session.uid,
    appointment_id: input.appointmentId,
    from_start: appointment.startAt,
    to_start: newStartAt,
  })

  return { ok: true }
}
