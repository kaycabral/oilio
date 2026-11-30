import type { Membership } from '@/domain'
import { ROLE_SUBJECT_NOUN, resolveSubjectName, type OperationalStatus } from '@/domain'
import type { TeamEntry } from '@/features/team/core/team-view'
import { getUsersByIds } from '@/shared/db/pg/users-store'
import { listInvitesForOrg } from '@/shared/org/invite-read'
import { listMemberOperationStatuses } from '@/shared/org/member-operation-read'
import { listMembershipsForOrg } from '@/shared/org/membership'
import { resolveBaseUrl } from '@/shared/site-url'
import 'server-only'

export type { TeamEntry, TeamViewFilter } from '@/features/team/core/team-view'

export type TeamSnapshot = {
  currentUserId: string
  orgId: string
  baseUrl: string
  entries: TeamEntry[]
  displayNameByUserId: Record<string, string>
  mobileByUserId: Record<string, string>
  birthDateByUserId: Record<string, string>
  operationalByUserId: Record<string, OperationalStatus>
  pendingCount: number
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
    const resolved = resolveSubjectName(m.userId, user, ROLE_SUBJECT_NOUN[m.role])
    if (resolved) displayNameByUserId[m.userId] = resolved
    if (user?.mobile) mobileByUserId[m.userId] = user.mobile
    if (user?.birthDate) birthDateByUserId[m.userId] = user.birthDate
  }
  return { displayNameByUserId, mobileByUserId, birthDateByUserId }
}

export async function loadTeamSnapshot(
  orgId: string,
  currentUserId: string,
): Promise<TeamSnapshot> {
  const baseUrl = await resolveBaseUrl()

  const [allMemberships, invites, memberOperations] = await Promise.all([
    listMembershipsForOrg(orgId),
    listInvitesForOrg(orgId),
    listMemberOperationStatuses(orgId),
  ])

  const operationalByUserId: Record<string, OperationalStatus> = {}
  for (const pro of memberOperations) {
    if (pro.userId) operationalByUserId[pro.userId] = pro.operationalStatus
  }

  const members = allMemberships.filter((m) => m.status !== 'revoked')
  const pendingInvites = invites.filter((i) => i.status === 'pending')

  const { displayNameByUserId, mobileByUserId, birthDateByUserId } =
    await loadMemberIdentities(members)

  return {
    currentUserId,
    orgId,
    baseUrl,
    entries: [
      ...members.map((member): TeamEntry => ({ kind: 'member', member })),
      ...pendingInvites.map((invite): TeamEntry => ({ kind: 'invite', invite })),
    ],
    displayNameByUserId,
    mobileByUserId,
    birthDateByUserId,
    operationalByUserId,
    pendingCount: pendingInvites.length,
  }
}
