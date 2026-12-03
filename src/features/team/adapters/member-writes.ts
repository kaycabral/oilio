import 'server-only'

import type { Membership, StoredInvite, StoredMemberOperation } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { inviteToRow } from '@/shared/db/mappers/invite'
import { toJsonOrNull, toJsonValue } from '@/shared/db/mappers/json'
import {
  memberOperationServiceRows,
  memberOperationToRow,
  memberOperationUnitRows,
} from '@/shared/db/mappers/member-operation'
import { must } from '@/shared/db/query'

export type MemberOperationChanges = Pick<
  StoredMemberOperation,
  'defaultCommission' | 'unitIds' | 'catalogServiceIds'
>

async function replaceJunctions(memberOperation: StoredMemberOperation): Promise<void> {
  const db = await sessionDb()
  const { orgId, id } = memberOperation
  must(
    await db
      .from('member_operation_units')
      .delete()
      .eq('org_id', orgId)
      .eq('member_operation_id', id),
  )
  must(
    await db
      .from('member_operation_services')
      .delete()
      .eq('org_id', orgId)
      .eq('member_operation_id', id),
  )
  const units = memberOperationUnitRows(memberOperation)
  if (units.length > 0) must(await db.from('member_operation_units').insert(units))
  const services = memberOperationServiceRows(memberOperation)
  if (services.length > 0) must(await db.from('member_operation_services').insert(services))
}

/** @remarks Inserts a professional's operation row and its unit/service junctions. */
export async function insertMemberOperation(memberOperation: StoredMemberOperation): Promise<void> {
  const db = await sessionDb()
  must(await db.from('member_operations').insert(memberOperationToRow(memberOperation)))
  await replaceJunctions(memberOperation)
}

/** @remarks Updates a professional's operation (and junctions); `false` when not found. */
export async function updateMemberOperationRow(
  orgId: string,
  memberOperationId: string,
  changes: MemberOperationChanges,
): Promise<boolean> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('member_operations')
      .update({
        default_commission: toJsonOrNull(changes.defaultCommission),
        unit_ids: toJsonValue(changes.unitIds),
        catalog_service_ids: toJsonValue(changes.catalogServiceIds),
        updated_at: new Date().toISOString(),
      })
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .select('user_id, created_at'),
  )
  const row = rows[0]
  if (!row) return false
  await replaceJunctions({
    id: memberOperationId,
    orgId,
    userId: row.user_id,
    createdAt: row.created_at,
    updatedAt: row.created_at,
    ...changes,
  })
  return true
}

/** @remarks Deletes a professional's operation; its junctions cascade. */
export async function deleteMemberOperationRow(
  orgId: string,
  memberOperationId: string,
): Promise<void> {
  const db = await sessionDb()
  must(await db.from('member_operations').delete().eq('org_id', orgId).eq('id', memberOperationId))
}

/** @remarks Patches a membership row (role, permissions, status). */
export async function patchMembership(
  orgId: string,
  membershipId: string,
  patch: Partial<Pick<Membership, 'role' | 'permissions' | 'status'>>,
): Promise<void> {
  const update: TablesUpdate<'memberships'> = { updated_at: new Date().toISOString() }
  if (patch.role !== undefined) update.role = patch.role
  if (patch.status !== undefined) update.status = patch.status
  if (patch.permissions !== undefined) update.permissions = toJsonValue(patch.permissions)
  const db = await sessionDb()
  must(await db.from('memberships').update(update).eq('org_id', orgId).eq('id', membershipId))
}

/** @remarks Persists a new invite with its delivery WhatsApp. */
export async function insertInvite(
  invite: StoredInvite,
  mobile: string,
  inviteeName: string | null,
  unitId: string | null,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db.from('invites').insert({
      ...inviteToRow(invite, mobile),
      invitee_name: inviteeName,
      unit_id: unitId,
    }),
  )
}

export async function revokePendingInvites(
  orgId: string,
  match: { inviteId: string } | { mobile: string },
): Promise<number> {
  const db = await sessionDb()
  const base = db
    .from('invites')
    .update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('org_id', orgId)
    .eq('status', 'pending')
  const scoped =
    'inviteId' in match ? base.eq('id', match.inviteId) : base.eq('mobile', match.mobile)
  const rows = must(await scoped.select('id'))
  return rows.length
}

/** @remarks Sets the units a member works in (`null` = every unit) through `set_member_units`. */
export async function setMemberUnits(
  orgId: string,
  membershipId: string,
  unitIds: string[] | null,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db.rpc('set_member_units', {
      p_org_id: orgId,
      p_membership_id: membershipId,
      p_unit_ids: unitIds,
    }),
  )
}
