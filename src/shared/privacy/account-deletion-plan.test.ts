import { describe, expect, it } from 'vitest'
import { planAccountDeletion, SOLE_OWNER_ERROR } from './account-deletion-plan'

type AccessKind = 'owner' | 'manager' | 'member_operator' | 'receptionist'
type Status = 'active' | 'invited' | 'suspended' | 'revoked'

function m(orgId: string, userId: string, accessKind: AccessKind, status: Status = 'active') {
  return { orgId, userId, accessKind, status }
}

describe('planAccountDeletion', () => {
  it('leaves every org where the user is not the owner', () => {
    const plan = planAccountDeletion(
      'u1',
      [m('a', 'u1', 'manager'), m('b', 'u1', 'receptionist'), m('c', 'u1', 'manager', 'revoked')],
      new Map(),
    )
    expect(plan).toEqual({ ok: true, leaveOrgIds: ['a', 'b'], eraseOrgIds: [] })
  })

  it('erases the business when the user is its only active member', () => {
    const plan = planAccountDeletion(
      'u1',
      [m('a', 'u1', 'owner')],
      new Map([['a', [m('a', 'u1', 'owner'), m('a', 'u2', 'manager', 'revoked')]]]),
    )
    expect(plan).toEqual({ ok: true, leaveOrgIds: [], eraseOrgIds: ['a'] })
  })

  it('refuses when the user is the only owner of an org with other active members', () => {
    const plan = planAccountDeletion(
      'u1',
      [m('a', 'u1', 'owner'), m('b', 'u1', 'manager')],
      new Map([['a', [m('a', 'u1', 'owner'), m('a', 'u2', 'receptionist')]]]),
    )
    expect(plan).toEqual({ ok: false, error: SOLE_OWNER_ERROR, blockingOrgIds: ['a'] })
  })

  it('allows deleting when another owner remains', () => {
    const plan = planAccountDeletion(
      'u1',
      [m('a', 'u1', 'owner')],
      new Map([['a', [m('a', 'u1', 'owner'), m('a', 'u2', 'owner'), m('a', 'u3', 'manager')]]]),
    )
    expect(plan).toEqual({ ok: true, leaveOrgIds: [], eraseOrgIds: [] })
  })
})
