'use server'

import type { AgendaBlock, StoredUnit } from '@/domain'
import { getSessionUser } from '@/shared/auth/session'
import { listAgendaBlocksByMemberOperationId } from '@/shared/org/agenda-block-read'
import { getMemberOperationByUserId } from '@/shared/org/member-operation-read'
import { getActiveOrgContext, getMembership } from '@/shared/org/membership'
import { listUnitsForOrg } from '@/shared/org/unit-read'

export type MemberBlocksData = {
  memberOperationId: string
  units: StoredUnit[]
  blocks: AgendaBlock[]
  orgTimezone: string
  canManage: boolean
}

export type MemberBlocksResult = { ok: true; data: MemberBlocksData } | { ok: false; error: string }

const DEFAULT_TIMEZONE = 'America/Sao_Paulo'

export async function loadMemberBlocks(userId: string): Promise<MemberBlocksResult> {
  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Not signed in' }
  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx?.membership.permissions.canManageOperators) {
    return { ok: false, error: 'Not allowed to manage the team' }
  }

  const { orgId } = ctx.membership
  const [member, memberOperation, units] = await Promise.all([
    getMembership(orgId, userId),
    getMemberOperationByUserId(orgId, userId),
    listUnitsForOrg(orgId),
  ])
  if (!member || !memberOperation) return { ok: false, error: 'Professional not found' }

  const blocks = (await listAgendaBlocksByMemberOperationId(orgId, memberOperation.id)).sort(
    (a, b) => (a.updatedAt < b.updatedAt ? 1 : -1),
  )
  return {
    ok: true,
    data: {
      memberOperationId: memberOperation.id,
      units: units.filter((u) => memberOperation.unitIds.includes(u.id)),
      blocks,
      orgTimezone: units[0]?.timezone ?? DEFAULT_TIMEZONE,
      canManage: member.accessKind !== 'owner' && member.userId !== session.uid,
    },
  }
}
