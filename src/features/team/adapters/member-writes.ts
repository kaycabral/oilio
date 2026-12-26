import 'server-only'

import type { CommissionRule, Membership, StoredInvite, StoredMemberOperation } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { inviteToRow } from '@/shared/db/mappers/invite'
import { toJsonOrNull, toJsonValue } from '@/shared/db/mappers/json'
import {
  memberOperationServiceRows,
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
  patch: Partial<Pick<Membership, 'accessKind' | 'permissions' | 'status'>>,
): Promise<void> {
  const update: TablesUpdate<'memberships'> = {}
  if (patch.accessKind !== undefined) update.access_kind = patch.accessKind
  if (patch.status !== undefined) update.status = patch.status
  if (patch.permissions !== undefined) update.permissions = toJsonValue(patch.permissions)
  const db = await sessionDb()
  must(await db.from('memberships').update(update).eq('org_id', orgId).eq('id', membershipId))
}

/** @remarks Persists a new invite with its delivery WhatsApp. */
export async function insertInvite(
  invite: StoredInvite,
  mobile: string,
  extra: { inviteeName: string | null; unitId: string | null; roleId: string | null },
): Promise<void> {
  const { inviteeName, unitId, roleId } = extra
  const db = await sessionDb()
  must(
    await db.from('invites').insert({
      ...inviteToRow(invite, mobile),
      invitee_name: inviteeName,
      unit_id: unitId,
      role_id: roleId,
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
    .update({ status: 'revoked' })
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

/** @remarks Moves a member to an org role through `assign_member_role` (flags and kind follow the role). */
export async function assignMemberRole(
  orgId: string,
  membershipId: string,
  roleId: string,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db.rpc('assign_member_role', {
      p_org_id: orgId,
      p_membership_id: membershipId,
      p_role_id: roleId,
    }),
  )
}

export type ServiceCommission = { serviceId: string; commission: CommissionRule }

/** @remarks Replaces a professional's own commission per service through `set_member_service_commissions`. */
export async function setMemberServiceCommissions(
  orgId: string,
  memberOperationId: string,
  commissions: ServiceCommission[],
): Promise<void> {
  const db = await sessionDb()
  must(
    await db.rpc('set_member_service_commissions', {
      p_org_id: orgId,
      p_member_operation_id: memberOperationId,
      p_commissions: toJsonValue(commissions),
    }),
  )
}
