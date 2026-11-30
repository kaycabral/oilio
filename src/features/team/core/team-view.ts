import type { Invite, Membership } from '@/domain'
import { filterBySearch } from '@/shared/list/filter-by-search'

export type TeamEntry = { kind: 'member'; member: Membership } | { kind: 'invite'; invite: Invite }

export type TeamViewFilter = 'all' | 'active' | 'pending'

export function filterTeamEntries(
  entries: readonly TeamEntry[],
  displayNameByUserId: Readonly<Record<string, string>>,
  { query, view }: { query: string; view: TeamViewFilter },
): TeamEntry[] {
  const inView = entries.filter((entry) => {
    if (view === 'active') return entry.kind === 'member'
    if (view === 'pending') return entry.kind === 'invite'
    return true
  })
  return filterBySearch(inView, query, (entry) =>
    entry.kind === 'member' ? [displayNameByUserId[entry.member.userId]] : [entry.invite.mobile],
  )
}
