import { membershipDocId } from '@/domain'
import { loadOpenOrdersForOrg } from '@/features/orders/adapters/order-financial-read'
import { patchMembership } from '@/features/team/adapters/member-writes'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow, appointmentToRow } from '@/shared/db/mappers/appointment'
import { must } from '@/shared/db/query'
import { getUserById } from '@/shared/db/users'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { listAgendaBlocksByMemberOperationId } from '@/shared/org/agenda-block-read'
import { listAppointmentsByMemberOperationId } from '@/shared/org/appointment-read'
import { listInvitesByStatus } from '@/shared/org/invite-read'
import {
  getMemberOperationByUserId,
  listMemberOperationsForOrg,
} from '@/shared/org/member-operation-read'
import { getMembership } from '@/shared/org/membership'
import { normalizeBrazilPhone } from '@cbrl/br/phone'
import 'server-only'

export type OffboardWarning = { kind: 'unit-without-memberOperation'; unitIds: string[] }

export type OffboardResult =
  { ok: true; warnings: OffboardWarning[] } | { ok: false; error: string }

async function findOpenComanda(orgId: string, targetUserId: string): Promise<string | null> {
  const openOrders = await loadOpenOrdersForOrg(orgId)
  for (const order of openOrders) {
    if (order.items.some((item) => item.attributedUserId === targetUserId)) return order.id
  }
  return null
}

async function resolveFutureAppointmentCancels(
  orgId: string,
  memberOperationId: string,
): Promise<{ id: string; cancelledAt: string; noticeMinutes: number }[]> {
  const appts = await listAppointmentsByMemberOperationId(orgId, memberOperationId)
  const nowMs = Date.now()
  const now = new Date().toISOString()
  const cancels: { id: string; cancelledAt: string; noticeMinutes: number }[] = []
  for (const appt of appts) {
    if (appt.status !== 'scheduled') continue
    if (new Date(appt.startAt).getTime() <= nowMs) continue
    const noticeMinutes = Math.max(
      0,
      Math.round((new Date(appt.startAt).getTime() - nowMs) / 60000),
    )
    cancels.push({ id: appt.id, cancelledAt: now, noticeMinutes })
  }
  return cancels
}

async function detectUnitsLeftWithoutMemberOperation(
  orgId: string,
  removedMemberOperationId: string,
  removedUnitIds: readonly string[],
): Promise<string[]> {
  if (removedUnitIds.length === 0) return []
  const memberOperations = await listMemberOperationsForOrg(orgId)
  const stillStaffed = new Set<string>()
  for (const pro of memberOperations) {
    if (pro.id === removedMemberOperationId) continue
    if (pro.operationalStatus !== 'operational') continue
    for (const unitId of pro.unitIds ?? []) stillStaffed.add(unitId)
  }
  return [...new Set(removedUnitIds)].filter((unitId) => !stillStaffed.has(unitId)).sort()
}

async function resolveMemberWhatsapp(targetUserId: string): Promise<string | null> {
  const user = await getUserById(targetUserId)
  const raw = user?.mobile ?? null
  return raw ? normalizeBrazilPhone(raw) : null
}

async function cancelAppointments(
  orgId: string,
  cancels: readonly { id: string; cancelledAt: string; noticeMinutes: number }[],
): Promise<void> {
  if (cancels.length === 0) return
  const db = await sessionDb()
  const rows = must(
    await db
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .in(
        'id',
        cancels.map((c) => c.id),
      ),
  )
  const byId = new Map(cancels.map((c) => [c.id, c] as const))
  for (const row of rows) {
    const cancel = byId.get(row.id)
    if (!cancel) continue
    const cancelled = {
      ...appointmentFromRow(row),
      status: 'cancelled' as const,
      cancelledAt: cancel.cancelledAt,
      cancelledBy: 'system' as const,
      cancelledNoticeMinutes: cancel.noticeMinutes,
      updatedAt: cancel.cancelledAt,
    }
    const next = appointmentToRow(cancelled, row.member_id)
    must(
      await db
        .from('appointments')
        .update({ status: next.status, tracking: next.tracking, updated_at: next.updated_at })
        .eq('org_id', orgId)
        .eq('id', row.id),
    )
  }
}

async function offboardMemberRows(args: {
  orgId: string
  targetUserId: string
  existingPro: { id: string; unitIds?: readonly string[] } | null
}): Promise<readonly string[]> {
  const { orgId, targetUserId, existingPro } = args
  const memberOperationId = existingPro?.id ?? null
  const removedUnitIds = existingPro ? (existingPro.unitIds ?? []) : []

  const appointmentCancels = memberOperationId
    ? await resolveFutureAppointmentCancels(orgId, memberOperationId)
    : []
  const agendaBlocks = memberOperationId
    ? await listAgendaBlocksByMemberOperationId(orgId, memberOperationId)
    : []
  const whatsapp = await resolveMemberWhatsapp(targetUserId)
  const pendingInvites = whatsapp
    ? (await listInvitesByStatus(orgId, 'pending')).filter(
        (invite) => invite.mobile && normalizeBrazilPhone(invite.mobile) === whatsapp,
      )
    : []

  await patchMembership(orgId, membershipDocId(orgId, targetUserId), { status: 'revoked' })
  await cancelAppointments(orgId, appointmentCancels)
  const db = await sessionDb()
  const blockIds = agendaBlocks.map((b) => b.id)
  if (blockIds.length > 0) {
    must(await db.from('agenda_blocks').delete().eq('org_id', orgId).in('id', blockIds))
  }
  if (memberOperationId) {
    must(
      await db
        .from('member_operation_services')
        .delete()
        .eq('org_id', orgId)
        .eq('member_operation_id', memberOperationId),
    )
    must(
      await db
        .from('member_operations')
        .update({ catalog_service_ids: [], updated_at: new Date().toISOString() })
        .eq('org_id', orgId)
        .eq('id', memberOperationId),
    )
  }
  const inviteIds = pendingInvites.map((i) => i.id)
  if (inviteIds.length > 0) {
    must(await db.from('invites').delete().eq('org_id', orgId).in('id', inviteIds))
  }
  return removedUnitIds
}

export async function offboardMemberInOrg(
  orgId: string,
  targetUserId: string,
): Promise<OffboardResult> {
  const member = await getMembership(orgId, targetUserId)
  if (!member) return { ok: false, error: 'Member not found' }
  if (member.role === 'owner') return { ok: false, error: 'Cannot remove the owner' }
  if (member.status === 'revoked') return { ok: true, warnings: [] }

  const openComanda = await findOpenComanda(orgId, targetUserId)
  if (openComanda) {
    return {
      ok: false,
      error: 'Feche ou cancele a comanda aberta deste profissional antes de removê-lo.',
    }
  }

  const existingPro = await getMemberOperationByUserId(orgId, targetUserId)
  let removedUnitIds: readonly string[]
  try {
    removedUnitIds = await offboardMemberRows({ orgId, targetUserId, existingPro })
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
  const unitsWithoutMemberOperation = existingPro
    ? await detectUnitsLeftWithoutMemberOperation(orgId, existingPro.id, removedUnitIds)
    : []
  const warnings: OffboardWarning[] =
    unitsWithoutMemberOperation.length > 0
      ? [{ kind: 'unit-without-memberOperation', unitIds: unitsWithoutMemberOperation }]
      : []
  return { ok: true, warnings }
}
