import type { Membership as FullMembership } from '@/domain'

type Membership = Pick<FullMembership, 'orgId' | 'userId' | 'accessKind' | 'status'>

export type AccountDeletionPlan =
  | { ok: true; leaveOrgIds: string[]; eraseOrgIds: string[] }
  | { ok: false; error: string; blockingOrgIds: string[] }

export const SOLE_OWNER_ERROR =
  'Você é o único proprietário de um negócio com outros membros. Remova a equipe antes de excluir sua conta.'

export function planAccountDeletion(
  userId: string,
  memberships: readonly Membership[],
  activeMembersByOrg: ReadonlyMap<string, readonly Membership[]>,
): AccountDeletionPlan {
  const blockingOrgIds: string[] = []
  const leaveOrgIds: string[] = []
  const eraseOrgIds: string[] = []
  for (const membership of memberships) {
    if (membership.status !== 'active') continue
    if (membership.accessKind !== 'owner') {
      leaveOrgIds.push(membership.orgId)
      continue
    }
    const others = (activeMembersByOrg.get(membership.orgId) ?? []).filter(
      (m) => m.userId !== userId && m.status === 'active',
    )
    if (others.length === 0) eraseOrgIds.push(membership.orgId)
    else if (!others.some((m) => m.accessKind === 'owner')) blockingOrgIds.push(membership.orgId)
  }
  if (blockingOrgIds.length > 0) return { ok: false, error: SOLE_OWNER_ERROR, blockingOrgIds }
  return { ok: true, leaveOrgIds, eraseOrgIds }
}
