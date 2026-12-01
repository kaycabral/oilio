import { Role } from '@/domain/types/enums'
import { Membership, withRoleDefaultedPermissions } from '@/domain/types/membership'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, toJsonValue } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeMembership = Schema.decodeUnknownSync(Membership)
const decodeRole = Schema.decodeUnknownSync(Role)

export function membershipFromRow(row: Tables<'memberships'>): Membership {
  return decodeMembership({
    id: row.id,
    orgId: row.org_id,
    userId: row.user_id,
    role: row.role,
    status: row.status,
    invitedBy: row.invited_by,
    joinedAt: iso(row.joined_at),
    updatedAt: iso(row.updated_at),
    rlsUnitScope: row.rls_unit_scope,
    permissions: withRoleDefaultedPermissions(decodeRole(row.role), row.permissions),
  })
}

export function membershipToRow(membership: Membership): TablesInsert<'memberships'> {
  return {
    org_id: membership.orgId,
    id: membership.id,
    user_id: membership.userId,
    role: membership.role,
    status: membership.status,
    rls_unit_scope: membership.rlsUnitScope,
    invited_by: membership.invitedBy,
    joined_at: membership.joinedAt,
    permissions: toJsonValue(membership.permissions),
    updated_at: membership.updatedAt,
  }
}
