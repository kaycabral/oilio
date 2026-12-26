import 'server-only'

import { resolveSubjectName, ROLE_SUBJECT_NOUN } from '@/domain'
import { listOrgRoles, listRoleIdsByUserId } from '@/features/roles/adapters/org-roles-read'
import type { OrgRole } from '@/features/roles/core/org-role'
import { getUsersByIds } from '@/shared/db/users'
import { listMembershipsForOrg } from '@/shared/org/membership'

export type RoleWithMembers = OrgRole & { memberNames: string[] }

export type RolesSnapshot = {
  roles: RoleWithMembers[]
  ownerCount: number
  currentRoleId: string | null
}

export async function loadRolesSnapshot(
  orgId: string,
  currentUserId: string,
): Promise<RolesSnapshot> {
  const [roles, memberships, roleIdByUserId] = await Promise.all([
    listOrgRoles(orgId),
    listMembershipsForOrg(orgId),
    listRoleIdsByUserId(orgId),
  ])
  const members = memberships.filter((m) => m.status !== 'revoked')
  const users = await getUsersByIds(members.map((m) => m.userId))
  const namesByRoleId = new Map<string, string[]>()
  for (const m of members) {
    const roleId = roleIdByUserId[m.userId]
    if (!roleId) continue
    const name =
      resolveSubjectName(m.userId, users.get(m.userId), ROLE_SUBJECT_NOUN[m.accessKind]) ??
      ROLE_SUBJECT_NOUN[m.accessKind]
    namesByRoleId.set(roleId, [...(namesByRoleId.get(roleId) ?? []), name])
  }
  return {
    roles: roles.map((role) => ({ ...role, memberNames: namesByRoleId.get(role.id) ?? [] })),
    ownerCount: members.filter((m) => m.accessKind === 'owner').length,
    currentRoleId: roleIdByUserId[currentUserId] ?? null,
  }
}
