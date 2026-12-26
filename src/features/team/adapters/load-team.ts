import {
  canAccessUnit,
  isCatalogService,
  resolveSubjectName,
  ROLE_SUBJECT_NOUN,
  type CatalogServiceItem,
  type MemberOperation,
  type MemberServiceCommission,
  type Membership,
  type OperationalStatus,
} from '@/domain'
import { listOrgRoles, listRoleIdsByUserId } from '@/features/roles/adapters/org-roles-read'
import type { OrgRole } from '@/features/roles/core/org-role'
import { isInviteExpired, orderTeamEntries, type TeamEntry } from '@/features/team/core/team-view'
import { listCatalogItems } from '@/shared/db/catalog-item-read'
import { getUsersByIds } from '@/shared/db/users'
import { listPendingTeamInvites } from '@/shared/org/invite-read'
import {
  listMemberOperationsForOrg,
  listMemberServiceCommissions,
} from '@/shared/org/member-operation-read'
import { listMembershipsForOrg } from '@/shared/org/membership'
import { resolveBaseUrl } from '@/shared/site-url'
import 'server-only'

export type { TeamEntry } from '@/features/team/core/team-view'

export type TeamSnapshot = {
  currentUserId: string
  orgId: string
  baseUrl: string
  entries: TeamEntry[]
  displayNameByUserId: Record<string, string>
  mobileByUserId: Record<string, string>
  birthDateByUserId: Record<string, string>
  operationalByUserId: Record<string, OperationalStatus>
  memberOperationByUserId: Record<string, MemberOperation>
  memberServiceCommissions: MemberServiceCommission[]
  services: CatalogServiceItem[]
  pendingCount: number
  roles: OrgRole[]
  roleIdByUserId: Record<string, string>
  roleIdByInviteId: Record<string, string>
}

async function loadMemberIdentities(members: Membership[]): Promise<{
  displayNameByUserId: Record<string, string>
  mobileByUserId: Record<string, string>
  birthDateByUserId: Record<string, string>
}> {
  const userByUserId = await getUsersByIds(members.map((m) => m.userId))
  const displayNameByUserId: Record<string, string> = {}
  const mobileByUserId: Record<string, string> = {}
  const birthDateByUserId: Record<string, string> = {}
  for (const m of members) {
    if (!m.userId) continue
    const user = userByUserId.get(m.userId)
    const resolved = resolveSubjectName(m.userId, user, ROLE_SUBJECT_NOUN[m.accessKind])
    if (resolved) displayNameByUserId[m.userId] = resolved
    if (user?.mobile) mobileByUserId[m.userId] = user.mobile
    if (user?.birthDate) birthDateByUserId[m.userId] = user.birthDate
  }
  return { displayNameByUserId, mobileByUserId, birthDateByUserId }
}

export async function loadTeamSnapshot(
  orgId: string,
  currentUserId: string,
  activeUnitId: string | null,
): Promise<TeamSnapshot> {
  const baseUrl = await resolveBaseUrl()

  const [
    allMemberships,
    invites,
    memberOperations,
    catalogItems,
    roles,
    roleIdByUserId,
    memberServiceCommissions,
  ] = await Promise.all([
    listMembershipsForOrg(orgId),
    listPendingTeamInvites(orgId, activeUnitId),
    listMemberOperationsForOrg(orgId),
    listCatalogItems(orgId),
    listOrgRoles(orgId),
    listRoleIdsByUserId(orgId),
    listMemberServiceCommissions(orgId),
  ])
  const roleIdByInviteId: Record<string, string> = {}
  for (const row of invites) if (row.roleId) roleIdByInviteId[row.invite.id] = row.roleId

  const operationalByUserId: Record<string, OperationalStatus> = {}
  for (const pro of memberOperations) {
    if (pro.userId) operationalByUserId[pro.userId] = pro.operationalStatus
  }
  const memberOperationByUserId: Record<string, MemberOperation> = {}
  for (const pro of memberOperations) {
    if (pro.userId) memberOperationByUserId[pro.userId] = pro
  }

  const members = allMemberships.filter(
    (m) => m.status !== 'revoked' && (activeUnitId === null || canAccessUnit(m, activeUnitId)),
  )
  const now = new Date()
  const inviteEntries = invites.map(({ invite, inviteeName }): TeamEntry => ({
    kind: 'invite',
    invite,
    inviteeName,
    expired: isInviteExpired(invite, now),
  }))

  const { displayNameByUserId, mobileByUserId, birthDateByUserId } =
    await loadMemberIdentities(members)

  return {
    currentUserId,
    orgId,
    baseUrl,
    entries: orderTeamEntries(
      [...members.map((member): TeamEntry => ({ kind: 'member', member })), ...inviteEntries],
      currentUserId,
    ),
    displayNameByUserId,
    mobileByUserId,
    birthDateByUserId,
    operationalByUserId,
    memberOperationByUserId,
    memberServiceCommissions,
    services: catalogItems.filter(isCatalogService),
    pendingCount: inviteEntries.filter((e) => e.kind === 'invite' && !e.expired).length,
    roles,
    roleIdByUserId,
    roleIdByInviteId,
  }
}
