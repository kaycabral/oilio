'use server'

import {
  catalogItemTerms,
  unitAllowsRetroactiveAppointments,
  unitCancellationPolicySnapshot,
  type Appointment,
  type Membership,
} from '@/domain'
import {
  decideSnapshotRefresh,
  validateEditableCustomer,
} from '@/features/agenda/core/appointment-edit'
import {
  parseAppointmentForm,
  readAppointmentId,
  resolveAppointmentDuration,
  resolveStartEnd,
} from '@/features/agenda/core/appointment-form'
import {
  decideCancel,
  decideExtendService,
  decideFinishService,
  decideNoShow,
  decideStartService,
  decideUnmarkNoShow,
} from '@/features/agenda/core/appointment-transitions'
import { commitAppointmentBooking } from '@/features/booking/adapters/commit-appointment'
import { startAttendance } from '@/features/orders/adapters/orders.actions'
import { revalidatePath } from 'next/cache'

import { resolveAppointmentUserIds } from '@/features/booking/adapters/appointment-user-ids'
import { sessionDb } from '@/shared/db/client'
import { newId } from '@/shared/db/new-id'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'

import { getAppointmentById } from '@/shared/org/appointment-read'
import { canActOnOwnedResource, requireOrgCtx } from '@/shared/org/membership'
import { getUnitById } from '@/shared/org/unit-read'
import {
  convertibleBlockId,
  DOUBLE_BOOK_MESSAGE,
  guardCustomerNotBlocked,
  loadActiveCatalogService,
  loadApprovedMemberOperation,
  memberIdOf,
  persistAppointmentUpdate,
  releaseConvertedBlock,
  resolveAppointmentCustomerId,
  writeAppointment,
  type AppointmentMutationResult,
} from './appointment-write-helpers'
import { validateAppointmentWrite } from './validate-appointment-write'

async function transition(
  existing: Appointment,
  changes: Partial<Appointment>,
  actorUid: string,
): Promise<AppointmentMutationResult> {
  const memberId = await memberIdOf(existing.orgId, existing.memberOperationId)
  if (!memberId) return { ok: false, error: 'Profissional não encontrado' }
  const written = await writeAppointment(
    { ...existing, ...changes, updatedAt: new Date().toISOString() },
    memberId,
    { actorUid, via: 'internal_panel', expectedStatus: existing.status },
  )
  if (!written.ok) return written
  revalidatePath('/agenda')
  return { ok: true, appointmentId: existing.id }
}

function ensureCanActOnAppointment(
  membership: Membership,
  appointment: Appointment,
): AppointmentMutationResult | null {
  if (canActOnOwnedResource(membership, appointment.memberOperatorUserId ?? '')) return null
  return { ok: false, error: 'Você só pode alterar os próprios agendamentos' }
}

function resolveBookableError(
  membership: Membership,
  memberOperation: { userId: string } | string,
): AppointmentMutationResult | null {
  if (typeof memberOperation === 'string') return { ok: false, error: memberOperation }
  if (!canActOnOwnedResource(membership, memberOperation.userId)) {
    return { ok: false, error: 'Você só pode agendar para si mesmo' }
  }
  return null
}

export async function cancelAppointment(appointmentId: string): Promise<AppointmentMutationResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }

  const existing = await getAppointmentById(r.ctx.membership.orgId, appointmentId)
  if (!existing) return { ok: false, error: 'Agendamento não encontrado' }
  {
    const denied = ensureCanActOnAppointment(r.ctx.membership, existing)
    if (denied) return denied
  }

  const decision = decideCancel(existing, 'staff', new Date().toISOString())
  if (!decision.ok) return { ok: false, error: decision.error }

  return transition(
    existing,
    {
      status: 'cancelled',
      cancelledBy: decision.value.cancelledBy,
      cancelledAt: decision.value.cancelledAt,
      cancelledNoticeMinutes: decision.value.noticeMinutes,
    },
    r.ctx.session.uid,
  )
}

export type ServiceMutationResult = { ok: true; orderId: string } | { ok: false; error: string }

async function loadOwnAppointment(appointmentId: string) {
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false as const, error: r.error }
  const existing = await getAppointmentById(r.ctx.membership.orgId, appointmentId)
  if (!existing) return { ok: false as const, error: 'Agendamento não encontrado' }
  const denied = ensureCanActOnAppointment(r.ctx.membership, existing)
  if (denied && !denied.ok) return { ok: false as const, error: denied.error }
  return { ok: true as const, existing, uid: r.ctx.session.uid }
}

/** @remarks Customer is in the chair: opens (or reuses) the appointment's sale so items can be added, and marks the appointment in service. */
export async function startService(appointmentId: string): Promise<ServiceMutationResult> {
  const loaded = await loadOwnAppointment(appointmentId)
  if (!loaded.ok) return loaded
  const decision = decideStartService(loaded.existing)
  if (!decision.ok) return decision
  const order = await startAttendance(appointmentId)
  if (!order.ok) return order
  const moved = await transition(loaded.existing, { status: 'in_service' }, loaded.uid)
  if (!moved.ok) return moved
  return { ok: true, orderId: order.orderId }
}

/** @remarks Attendance is over: the appointment counts as attended and its sale stays open until someone with the close-sales permission charges it. */
export async function finishService(appointmentId: string): Promise<ServiceMutationResult> {
  const loaded = await loadOwnAppointment(appointmentId)
  if (!loaded.ok) return loaded
  const decision = decideFinishService(loaded.existing)
  if (!decision.ok) return decision
  const order = await startAttendance(appointmentId)
  if (!order.ok) return order
  const moved = await transition(loaded.existing, { status: 'completed' }, loaded.uid)
  if (!moved.ok) return moved
  return { ok: true, orderId: order.orderId }
}

/** @remarks Running late: pushes the actual end of an appointment in service by one step; the next customer's slot is kept and the agenda shows the overlap. */
export async function extendService(appointmentId: string): Promise<AppointmentMutationResult> {
  const loaded = await loadOwnAppointment(appointmentId)
  if (!loaded.ok) return loaded
  const decision = decideExtendService(loaded.existing)
  if (!decision.ok) return decision
  const db = await sessionDb()
  const { error } = await db.rpc('extend_appointment', {
    p_org_id: loaded.existing.orgId,
    p_appointment_id: loaded.existing.id,
    p_minutes: decision.value.minutes,
  })
  if (error) return { ok: false, error: messageForCategory(classifyError(error)) }
  revalidatePath('/agenda')
  return { ok: true, appointmentId: loaded.existing.id }
}

/** @remarks The sale to charge for an attended appointment, opening one if it has none yet. */
export async function openAppointmentSale(appointmentId: string): Promise<ServiceMutationResult> {
  const loaded = await loadOwnAppointment(appointmentId)
  if (!loaded.ok) return loaded
  const order = await startAttendance(appointmentId)
  if (!order.ok) return order
  return { ok: true, orderId: order.orderId }
}

export async function markAppointmentNoShow(
  appointmentId: string,
): Promise<AppointmentMutationResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }

  const existing = await getAppointmentById(r.ctx.membership.orgId, appointmentId)
  if (!existing) return { ok: false, error: 'Agendamento não encontrado' }
  {
    const denied = ensureCanActOnAppointment(r.ctx.membership, existing)
    if (denied) return denied
  }

  const now = new Date()
  const decision = decideNoShow(existing, now)
  if (!decision.ok) return { ok: false, error: decision.error }

  const nowIso = now.toISOString()
  return transition(
    existing,
    { status: 'no_show', noShowMarkedAt: nowIso, noShowMarkedBy: r.ctx.session.uid },
    r.ctx.session.uid,
  )
}

export async function unmarkAppointmentNoShow(
  appointmentId: string,
): Promise<AppointmentMutationResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }

  const existing = await getAppointmentById(r.ctx.membership.orgId, appointmentId)
  if (!existing) return { ok: false, error: 'Agendamento não encontrado' }
  {
    const denied = ensureCanActOnAppointment(r.ctx.membership, existing)
    if (denied) return denied
  }

  const decision = decideUnmarkNoShow(existing)
  if (!decision.ok) return { ok: false, error: decision.error }

  return transition(existing, { status: 'scheduled' }, r.ctx.session.uid)
}

export async function updateAppointment(
  appointmentId: string,
  formData: FormData,
): Promise<AppointmentMutationResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }
  const parsed = parseAppointmentForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const unit = await getUnitById(r.ctx.membership.orgId, parsed.unitId)
  if (!unit) return { ok: false, error: 'Unidade não encontrada' }

  const editable = validateEditableCustomer(parsed)
  if (!editable.ok) return { ok: false, error: editable.error }
  const customerId = editable.value.customerId

  const editGuard = await guardCustomerNotBlocked(r.ctx.membership.orgId, customerId)
  if (editGuard) return editGuard

  const previous = await getAppointmentById(r.ctx.membership.orgId, appointmentId)
  if (!previous) return { ok: false, error: 'Agendamento não encontrado' }
  {
    const denied = ensureCanActOnAppointment(r.ctx.membership, previous)
    if (denied) return denied
  }

  const [item, memberOperation] = await Promise.all([
    loadActiveCatalogService(r.ctx.membership.orgId, parsed.serviceId, parsed.unitId),
    loadApprovedMemberOperation(r.ctx.membership.orgId, parsed.memberOperationId),
  ])
  if (typeof item === 'string') return { ok: false, error: item }
  {
    const denied = resolveBookableError(r.ctx.membership, memberOperation)
    if (denied) return denied
  }
  if (typeof memberOperation === 'string') return { ok: false, error: memberOperation }
  const reassigned =
    parsed.memberOperationId !== previous.memberOperationId ||
    parsed.serviceId !== previous.serviceId
  if (reassigned && !memberOperation.catalogServiceIds.includes(parsed.serviceId)) {
    return { ok: false, error: `${memberOperation.name} não faz este serviço` }
  }

  const resolved = catalogItemTerms(item)
  const { serviceOrUnitChanged, effectiveDurationMinutes } = decideSnapshotRefresh({
    parsed,
    previous,
    resolvedDurationMinutes: resolved.durationMinutes,
  })

  const duration = resolveAppointmentDuration(parsed, effectiveDurationMinutes)
  if (typeof duration === 'string') return { ok: false, error: duration }
  const times = resolveStartEnd({ timezone: unit.timezone }, parsed, duration)
  if (typeof times === 'string') return { ok: false, error: times }
  const { startAt, endAt } = times

  const validation = await validateAppointmentWrite({
    orgId: r.ctx.membership.orgId,
    unit,
    userId: r.ctx.session.uid,
    surface: 'reception',
    parsed,
    startAt,
    endAt,
    customerId,
    serviceCategoryId: item.categoryId,
    excludeAppointmentId: appointmentId,
    allowPast: unitAllowsRetroactiveAppointments(unit.agenda),
  })
  if (!validation.ok) {
    return { ok: false, error: validation.error, conflicts: validation.conflicts }
  }

  return persistAppointmentUpdate({
    orgId: r.ctx.membership.orgId,
    actorUid: r.ctx.session.uid,
    appointmentId,
    parsed: { ...parsed, customerId },
    previous,
    startAt,
    endAt,
    resolved,
    serviceOrUnitChanged,
  })
}

export async function createAppointment(formData: FormData): Promise<AppointmentMutationResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }
  const parsed = parseAppointmentForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const unit = await getUnitById(r.ctx.membership.orgId, parsed.unitId)
  if (!unit) return { ok: false, error: 'Unidade não encontrada' }

  const [item, memberOperation] = await Promise.all([
    loadActiveCatalogService(r.ctx.membership.orgId, parsed.serviceId, parsed.unitId),
    loadApprovedMemberOperation(r.ctx.membership.orgId, parsed.memberOperationId),
  ])
  if (typeof item === 'string') return { ok: false, error: item }
  const bookableError = resolveBookableError(r.ctx.membership, memberOperation)
  if (bookableError) return bookableError

  const resolved = catalogItemTerms(item)

  const duration = resolveAppointmentDuration(parsed, resolved.durationMinutes)
  if (typeof duration === 'string') return { ok: false, error: duration }
  const times = resolveStartEnd({ timezone: unit.timezone }, parsed, duration)
  if (typeof times === 'string') return { ok: false, error: times }
  const { startAt, endAt } = times

  const resolvedCustomer = await resolveAppointmentCustomerId(r.ctx.membership, parsed)
  if (!resolvedCustomer.ok) return resolvedCustomer
  const customerId = resolvedCustomer.customerId

  const createGuard = await guardCustomerNotBlocked(r.ctx.membership.orgId, customerId)
  if (createGuard) return createGuard

  const replacesBlockId = await convertibleBlockId(
    r.ctx.membership.orgId,
    formString(formData, 'replacesBlockId'),
    parsed.memberOperationId,
  )

  const validation = await validateAppointmentWrite({
    orgId: r.ctx.membership.orgId,
    unit,
    userId: r.ctx.session.uid,
    surface: 'reception',
    parsed,
    startAt,
    endAt,
    customerId,
    serviceCategoryId: item.categoryId,
    allowPast: unitAllowsRetroactiveAppointments(unit.agenda),
    excludeBlockId: replacesBlockId,
  })
  if (!validation.ok) {
    return { ok: false, error: validation.error, conflicts: validation.conflicts }
  }

  const userIds = await resolveAppointmentUserIds(
    r.ctx.membership.orgId,
    customerId,
    parsed.memberOperationId,
  )
  if (!userIds.ok) return userIds

  const appointmentId = newId()
  const now = new Date().toISOString()
  const appointment: Appointment = {
    id: appointmentId,
    orgId: r.ctx.membership.orgId,
    unitId: parsed.unitId,
    memberOperationId: parsed.memberOperationId,
    customerId,
    serviceId: parsed.serviceId,
    startAt,
    endAt,
    status: 'scheduled',
    servicePriceCentsSnapshot: resolved.priceCents,
    serviceDurationMinutesSnapshot: resolved.durationMinutes,
    commissionSnapshot: resolved.commission,
    cancellationPolicySnapshot: unitCancellationPolicySnapshot(unit.agenda),
    customerUserId: userIds.ids.customerUserId,
    memberOperatorUserId: userIds.ids.memberOperatorUserId,
    attribution: null,
    createdAt: now,
    updatedAt: now,
  }

  const commit = await commitAppointmentBooking({
    appointment,
    memberId: userIds.ids.memberId,
    actorUid: r.ctx.session.uid,
    via: 'internal_panel',
  })
  if (!commit.ok) {
    return {
      ok: false,
      error: DOUBLE_BOOK_MESSAGE,
      conflicts: ['agendamento existente'],
    }
  }
  if (replacesBlockId) await releaseConvertedBlock(r.ctx.membership.orgId, replacesBlockId)

  revalidatePath('/agenda')
  return { ok: true, appointmentId }
}

export type AppointmentFormActionState = { ok: boolean; error?: string }

export async function cancelAppointmentFormAction(
  _prev: AppointmentFormActionState,
  formData: FormData,
): Promise<AppointmentFormActionState> {
  const id = readAppointmentId(formData)
  if (!id) return { ok: false, error: 'Agendamento não informado' }
  const res = await cancelAppointment(id)
  return res.ok ? { ok: true } : { ok: false, error: res.error }
}

export async function markAppointmentNoShowFormAction(
  _prev: AppointmentFormActionState,
  formData: FormData,
): Promise<AppointmentFormActionState> {
  const id = readAppointmentId(formData)
  if (!id) return { ok: false, error: 'Agendamento não informado' }
  const res = await markAppointmentNoShow(id)
  return res.ok ? { ok: true } : { ok: false, error: res.error }
}

export async function unmarkAppointmentNoShowFormAction(
  _prev: AppointmentFormActionState,
  formData: FormData,
): Promise<AppointmentFormActionState> {
  const id = readAppointmentId(formData)
  if (!id) return { ok: false, error: 'Agendamento não informado' }
  const res = await unmarkAppointmentNoShow(id)
  return res.ok ? { ok: true } : { ok: false, error: res.error }
}

export async function extendServiceFormAction(
  _prev: AppointmentFormActionState,
  formData: FormData,
): Promise<AppointmentFormActionState> {
  const id = readAppointmentId(formData)
  if (!id) return { ok: false, error: 'Agendamento não informado' }
  const res = await extendService(id)
  return res.ok ? { ok: true } : { ok: false, error: res.error }
}

export async function rescheduleAppointmentFormAction(
  _prev: AppointmentFormActionState,
  formData: FormData,
): Promise<AppointmentFormActionState> {
  const id = readAppointmentId(formData)
  if (!id) return { ok: false, error: 'Agendamento não informado' }
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }
  const existing = await getAppointmentById(r.ctx.membership.orgId, id)
  if (!existing) return { ok: false, error: 'Agendamento não encontrado' }
  if (existing.status !== 'scheduled' || existing.startAt <= new Date().toISOString()) {
    return { ok: false, error: 'Só dá para mover agendamentos que ainda não começaram' }
  }
  const update = new FormData()
  update.set('unitId', existing.unitId)
  update.set(
    'memberOperationId',
    formString(formData, 'memberOperationId') || existing.memberOperationId,
  )
  update.set('serviceId', existing.serviceId)
  update.set('customerMode', 'existing')
  update.set('customerId', existing.customerId)
  update.set('date', formString(formData, 'date'))
  update.set('startTime', formString(formData, 'startTime'))
  const res = await updateAppointment(id, update)
  return res.ok ? { ok: true } : { ok: false, error: res.error }
}
