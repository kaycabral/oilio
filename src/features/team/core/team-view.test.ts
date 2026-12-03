import { buildInvite, buildMembership } from '@/shared/fixtures/domain-builders'
import { describe, expect, it } from 'vitest'
import { isInviteExpired, orderTeamEntries, type TeamEntry } from './team-view'

const NOW = '2026-12-03T12:00:00.000Z'

const member = (userId: string): TeamEntry => ({
  kind: 'member',
  member: buildMembership('org', userId, NOW),
})

const invite = (id: string, expired: boolean): TeamEntry => ({
  kind: 'invite',
  invite: buildInvite(id, 'org', NOW),
  inviteeName: null,
  expired,
})

const ids = (entries: TeamEntry[]) =>
  entries.map((e) => (e.kind === 'member' ? e.member.userId : e.invite.id))

describe('orderTeamEntries', () => {
  it('puts the signed-in member first, then members, pending and expired invites', () => {
    const entries = [
      invite('old', true),
      member('a'),
      invite('new', false),
      member('me'),
      member('b'),
    ]
    expect(ids(orderTeamEntries(entries, 'me'))).toEqual(['me', 'a', 'b', 'new', 'old'])
  })

  it('keeps the original order inside each group', () => {
    expect(ids(orderTeamEntries([member('z'), member('a')], 'me'))).toEqual(['z', 'a'])
  })
})

describe('isInviteExpired', () => {
  const now = new Date('2026-12-03T12:00:00Z')

  it('is expired once the deadline has passed', () => {
    expect(isInviteExpired({ expiresAt: '2026-12-03T11:59:59Z' }, now)).toBe(true)
    expect(isInviteExpired({ expiresAt: '2026-12-05T12:00:00Z' }, now)).toBe(false)
  })
})
