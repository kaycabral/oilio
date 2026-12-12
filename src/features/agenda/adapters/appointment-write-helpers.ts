import { revalidatePath } from 'next/cache'

import type { Appointment, MemberOperation, catalogItemTerms } from '@/domain'
import {
  type AppointmentActorRole,
  type CatalogItem,
  computeNoticeMinutes,
  findAppointmentConflicts,
  getBlockSegmentsForDay,
  getOrgDayBoundsUtc,
  isCatalogService,
  isOperational,
} from '@/domain'

import { type SlotInput } from '@/features/agenda/core/appointment-form'
import { blockLabel } from '@/features/agenda/core/quick-block'

import { resolveAppointmentUserIds } from '@/features/booking/adapters/appointment-user-ids'
import { isSlotTaken, logDoubleBookBlocked } from '@/features/booking/adapters/commit-appointment'
import { getCatalogItemById } from '@/shared/db/catalog-item-read'
import { sessionDb } from '@/shared/db/client'
import { appointmentToRow } from '@/shared/db/mappers/appointment'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { listAgendaBlocksForUnit } from '@/shared/org/agenda-block-read'
import { listMemberOperationAppointmentsInRange } from '@/shared/org/appointment-read'
import { getMemberOperationById } from '@/shared/org/member-operation-read'
import { assertCustomerIdNotBlocked } from '@/shared/privacy/assert-customer-not-blocked'

import { AuthzError, getMembership } from '@/shared/org/membership'

export type AppointmentMutationResult =
  { ok: true; appointmentId: string } | { ok: false; error: string; conflicts?: string[] }

export async function guardCustomerNotBlocked(
  orgId: string,
  customerId: string,
): Promise<{ ok: false; error: string } | null> {
  try {
    await assertCustomerIdNotBlocked(orgId, customerId)
    return null
  } catch (e) {
    if (e instanceof AuthzError) {
      return { ok: false, error: 'Cliente bloqueado neste estabelecimento (exclusão LGPD).' }
    }
    throw e
  }
}

export { resolveCustomerIdForWrite as resolveAppointmentCustomerId } from '@/shared/org/resolve-customer-for-write'

export async function loadActiveCatalogService(
  orgId: string,
  serviceId: string,
  unitId: string,
): Promise<CatalogItem | string> {
  const item = await getCatalogItemById(orgId, serviceId)
  if (!item || item.unitId !== unitId) return 'Serviço não encontrado nesta unidade'
  if (!isCatalogService(item)) return 'Item não é um serviço'
  if (!item.active) return 'Serviço inativo'
  return item
}

export async function loadApprovedMemberOperation(
  orgId: string,
  memberOperationId: string,
): Promise<MemberOperation | string> {
  const memberOperation = await getMemberOperationById(orgId, memberOperationId)
  if (!memberOperation) return 'Profissional não encontrado'
  if (!isOperational(memberOperation.operationalStatus)) {
    return `Profissional não está operacional para receber agendamentos (status: ${memberOperation.operationalStatus}).`
  }
  const membership = await getMembership(orgId, memberOperation.userId)
  if (!membership || membership.status !== 'active' || !membership.permissions.canBeBooked) {
    return 'Profissional não está habilitado para receber agendamentos (capacidade de agenda desligada).'
  }
  return memberOperation
}

export async function checkSlotConflicts(args: {
  orgId: string
  org: { timezone: string }
  parsed: SlotInput
  startAt: string
  endAt: string
  excludeAppointmentId?: string
  excludeBlockId?: string
}): Promise<{ error: string; conflicts: string[] } | null> {
  const { orgId, org, parsed, startAt, endAt, excludeAppointmentId, excludeBlockId } = args
  const { startUtc: dayStart, endUtc: dayEnd } = getOrgDayBoundsUtc(parsed.date, org.timezone)
  const [existing, blocks] = await Promise.all([
    listMemberOperationAppointmentsInRange(orgId, parsed.memberOperationId, {
      startUtc: dayStart,
      endUtc: dayEnd,
    }),
    listAgendaBlocksForUnit(orgId, parsed.unitId),
  ])
  const blockSegments = getBlockSegmentsForDay(
    blocks.filter((b) => b.id !== excludeBlockId),
    parsed.date,
    org.timezone,
  )
  const conflicts = findAppointmentConflicts({
    proposed: { startAt, endAt },
    memberOperationId: parsed.memberOperationId,
    existing,
    blockSegments,
    date: parsed.date,
    tz: org.timezone,
    excludeAppointmentId,
  })
  if (conflicts.length === 0) return null
  const labels = conflicts.map((c) =>
    c.kind === 'appointment' ? 'agendamento existente' : `bloqueio "${blockLabel(c.reason)}"`,
  )
  return { error: `Conflito com ${labels.join(', ')}`, conflicts: labels }
}

export const DOUBLE_BOOK_MESSAGE =
  'O profissional já tem um atendimento nesse horário (pode ser em outra unidade). Recarregue a agenda e escolha outro.'

/** @remarks
 * Writes `next` over the stored appointment (status changes, edits and
 * reschedules alike). An overlap with another scheduled appointment of the
 * professional fails on `appointments_no_double_book` and comes back as the
 * double-booking message; any other database error as its generic category
 * message.
 */
export async function writeAppointment(
  next: Appointment,
  memberId: string,
  context: { actorUid: string; via: string; expectedStatus: Appointment['status'] },
): Promise<{ ok: true } | { ok: false; error: string; conflicts?: string[] }> {
  const db = await sessionDb()
  const { data, error } = await db
    .from('appointments')
    .update(appointmentToRow(next, memberId))
    .eq('org_id', next.orgId)
    .eq('id', next.id)
    .eq('status', context.expectedStatus)
    .select('id')
  if (error) {
    if (isSlotTaken(error)) {
      logDoubleBookBlocked(next, context.actorUid, context.via)
      return { ok: false, error: DOUBLE_BOOK_MESSAGE, conflicts: ['agendamento existente'] }
    }
    return { ok: false, error: messageForCategory(classifyError(error)) }
  }
  if (data.length === 0) {
    return { ok: false, error: 'O agendamento mudou em outro aparelho. Atualize a agenda.' }
  }
  return { ok: true }
}

/** @remarks The block a booking may take over: a one-off block of that same professional; any other id is ignored so it keeps guarding its time. */
export async function convertibleBlockId(
  orgId: string,
  blockId: string,
  memberOperationId: string,
): Promise<string | undefined> {
  if (!blockId) return undefined
  const db = await sessionDb()
  const row = must(
    await db
      .from('agenda_blocks')
      .select('id, kind, member_operation_id')
      .eq('org_id', orgId)
      .eq('id', blockId)
      .maybeSingle(),
  )
  return row?.kind === 'one_off' && row.member_operation_id === memberOperationId
    ? row.id
    : undefined
}

/** @remarks Drops the block a booking just took over; the booking stands even if this fails. */
export async function releaseConvertedBlock(orgId: string, blockId: string): Promise<void> {
  const db = await sessionDb()
  await db.from('agenda_blocks').delete().eq('org_id', orgId).eq('id', blockId)
}

/** @remarks The membership id behind a professional (`member_operations.member_id`). */
export async function memberIdOf(orgId: string, memberOperationId: string): Promise<string | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('member_operations')
      .select('member_id')
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .maybeSingle(),
  )
  return row?.member_id ?? null
}

export async function persistAppointmentUpdate(args: {
  orgId: string
  actorUid: string
  appointmentId: string
  parsed: SlotInput & { customerId: string }
  previous: Appointment
  startAt: string
  endAt: string
  resolved: ReturnType<typeof catalogItemTerms>
  serviceOrUnitChanged: boolean
}): Promise<AppointmentMutationResult> {
  const { orgId, actorUid, appointmentId, parsed, previous, startAt, endAt, resolved } = args
  const userIds = await resolveAppointmentUserIds(
    orgId,
    parsed.customerId,
    parsed.memberOperationId,
  )
  if (!userIds.ok) return userIds

  const now = new Date().toISOString()
  const rescheduledBy: AppointmentActorRole = 'staff'
  const next: Appointment = {
    ...previous,
    unitId: parsed.unitId,
    memberOperationId: parsed.memberOperationId,
    serviceId: parsed.serviceId,
    customerId: parsed.customerId,
    startAt,
    endAt,
    customerUserId: userIds.ids.customerUserId,
    memberOperatorUserId: userIds.ids.memberOperatorUserId,
    ...(args.serviceOrUnitChanged
      ? {
          servicePriceCentsSnapshot: resolved.priceCents,
          serviceDurationMinutesSnapshot: resolved.durationMinutes,
          commissionSnapshot: resolved.commission,
        }
      : {}),
    ...(startAt !== previous.startAt
      ? {
          rescheduledAt: now,
          rescheduledBy,
          rescheduledNoticeMinutes: computeNoticeMinutes(previous.startAt, now),
        }
      : {}),
    updatedAt: now,
  }

  const written = await writeAppointment(next, userIds.ids.memberId, {
    actorUid,
    via: 'internal_panel',
    expectedStatus: previous.status,
  })
  if (!written.ok) return written

  revalidatePath('/agenda')
  return { ok: true, appointmentId }
}
