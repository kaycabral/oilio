import type { Invite, Membership } from '@/domain'

export type TeamInviteEntry = {
  kind: 'invite'
  invite: Invite
  inviteeName: string | null
  expired: boolean
}

export type TeamEntry = { kind: 'member'; member: Membership } | TeamInviteEntry

export function isInviteExpired(invite: Pick<Invite, 'expiresAt'>, now: Date): boolean {
  return new Date(invite.expiresAt).getTime() <= now.getTime()
}

function entryRank(entry: TeamEntry, currentUserId: string): number {
  if (entry.kind === 'invite') return entry.expired ? 3 : 2
  return entry.member.userId === currentUserId ? 0 : 1
}

export function orderTeamEntries(
  entries: readonly TeamEntry[],
  currentUserId: string,
): TeamEntry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        entryRank(a.entry, currentUserId) - entryRank(b.entry, currentUserId) || a.index - b.index,
    )
    .map(({ entry }) => entry)
}
