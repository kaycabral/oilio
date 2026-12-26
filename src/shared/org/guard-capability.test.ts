import { defaultPermissionsForRole, type AccessKind, type Membership } from '@/domain'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getUserById: vi.fn(),
  readRows: vi.fn<() => Promise<Record<string, unknown>[]>>(),
}))

vi.mock('@/shared/auth/session', () => ({ getSessionUser: mocks.getSessionUser }))
vi.mock('@/shared/db/users', () => ({
  getUserById: mocks.getUserById,
  getUsersByIds: vi.fn(),
}))
vi.mock('@/shared/db/client', async () => {
  const { fakeDb } = await import('@/shared/db/test/fake-db')
  return { sessionDb: () => Promise.resolve(fakeDb(() => mocks.readRows())) }
})
vi.mock('@/shared/org/billing-read', () => ({ getCurrentTier: vi.fn() }))

import {
  canActOnOwnedResource,
  canVoidSales,
  guardCapability,
  hasMembershipCapability,
  operatesFrontDesk,
  requireCanVoidSales,
} from './membership'

const ORG = 'org-1'
const UID = 'user-1'

function membership(role: AccessKind, userId = UID): Membership {
  return {
    orgId: ORG,
    id: `${ORG}_${userId}`,
    userId,
    accessKind: role,
    status: 'active',
    accessUnitIds: null,
    invitedBy: null,
    joinedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    permissions: defaultPermissionsForRole(role),
  }
}

function membershipRow(role: AccessKind): Record<string, unknown> {
  return {
    org_id: ORG,
    id: `${ORG}_${UID}`,
    user_id: UID,
    last_event_version: 1,
    access_kind: role,
    status: 'active',
    access_unit_ids: null,
    invited_by: null,
    joined_at: '2026-01-01T00:00:00.000Z',
    permissions: defaultPermissionsForRole(role),
    updated_at: '2026-01-01T00:00:00.000Z',
  }
}

function signedInAs(role: AccessKind): void {
  mocks.getSessionUser.mockResolvedValue({ uid: UID, emailVerified: true })
  mocks.getUserById.mockResolvedValue({ uid: UID, currentOrgId: ORG })
  mocks.readRows.mockResolvedValue([membershipRow(role)])
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('hasMembershipCapability', () => {
  it('reads the capability straight off the matrix', () => {
    expect(hasMembershipCapability(membership('owner'), 'canManageCustomers')).toBe(true)
    expect(hasMembershipCapability(membership('member_operator'), 'canManageCustomers')).toBe(false)
    expect(hasMembershipCapability(membership('member_operator'), 'canCreateAppointment')).toBe(
      true,
    )
  })
})

describe('operatesFrontDesk', () => {
  it('is true for owner/manager/receptionist (the balcão)', () => {
    expect(operatesFrontDesk(membership('owner'))).toBe(true)
    expect(operatesFrontDesk(membership('manager'))).toBe(true)
    expect(operatesFrontDesk(membership('receptionist'))).toBe(true)
  })

  it('is false for a self-scoped memberOperation', () => {
    expect(operatesFrontDesk(membership('member_operator'))).toBe(false)
  })
})

describe('canActOnOwnedResource', () => {
  it('lets the balcão act on anyone’s resource', () => {
    expect(canActOnOwnedResource(membership('receptionist'), 'someone-else')).toBe(true)
    expect(canActOnOwnedResource(membership('manager'), 'someone-else')).toBe(true)
  })

  it('lets a memberOperation act only on their own resource', () => {
    const pro = membership('member_operator', 'pro-1')
    expect(canActOnOwnedResource(pro, 'pro-1')).toBe(true)
    expect(canActOnOwnedResource(pro, 'pro-2')).toBe(false)
  })
})

describe('guardCapability', () => {
  it('allows when the membership carries the capability', async () => {
    signedInAs('receptionist')

    const res = await guardCapability('canManageCustomers')

    expect(res.ok).toBe(true)
  })

  it('denies when the membership lacks the capability', async () => {
    signedInAs('member_operator')

    const res = await guardCapability('canManageCustomers')

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toContain('canManageCustomers')
  })

  it('allows a memberOperation the capabilities its preset carries (own agenda)', async () => {
    signedInAs('member_operator')

    expect((await guardCapability('canCreateAppointment')).ok).toBe(true)
    expect((await guardCapability('canCancelAppointment')).ok).toBe(true)
  })

  it('propagates the auth-context error when not signed in', async () => {
    mocks.getSessionUser.mockResolvedValue(null)

    const res = await guardCapability('canManageCustomers')

    expect(res.ok).toBe(false)
    expect(mocks.readRows).not.toHaveBeenCalled()
  })

  it('allows the owner and the manager and denies operators for canManageBilling', async () => {
    for (const role of ['owner', 'manager'] as const) {
      signedInAs(role)
      expect((await guardCapability('canManageBilling')).ok).toBe(true)
    }

    for (const role of ['receptionist', 'member_operator'] as const) {
      signedInAs(role)
      const res = await guardCapability('canManageBilling')
      expect(res.ok).toBe(false)
      if (!res.ok) expect(res.error).toContain('canManageBilling')
    }
  })
})

describe('canVoidSales', () => {
  it('grants voiding through canVoidSales alone, without finances', () => {
    const desk = membership('receptionist')
    desk.permissions = { ...desk.permissions, canVoidSales: true }

    expect(canVoidSales(desk)).toBe(true)
    expect(hasMembershipCapability(desk, 'canViewFinancials')).toBe(false)
  })

  it('keeps granting voiding to whoever sees the finances', () => {
    const finance = membership('receptionist')
    finance.permissions = { ...finance.permissions, canViewFinancials: true }

    expect(canVoidSales(finance)).toBe(true)
  })

  it('denies voiding without either permission', () => {
    expect(canVoidSales(membership('receptionist'))).toBe(false)
    expect(canVoidSales(membership('member_operator'))).toBe(false)
  })
})

describe('requireCanVoidSales', () => {
  it('allows the manager and refuses the reception preset', async () => {
    signedInAs('manager')
    expect((await requireCanVoidSales()).ok).toBe(true)

    signedInAs('receptionist')
    const res = await requireCanVoidSales()
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toContain('canVoidSales')
  })

  it('allows a role granted only canVoidSales', async () => {
    mocks.getSessionUser.mockResolvedValue({ uid: UID, emailVerified: true })
    mocks.getUserById.mockResolvedValue({ uid: UID, currentOrgId: ORG })
    const row = membershipRow('receptionist')
    row.permissions = { ...defaultPermissionsForRole('receptionist'), canVoidSales: true }
    mocks.readRows.mockResolvedValue([row])

    expect((await requireCanVoidSales()).ok).toBe(true)
  })

  it('propagates the auth-context error when not signed in', async () => {
    mocks.getSessionUser.mockResolvedValue(null)

    expect((await requireCanVoidSales()).ok).toBe(false)
  })
})
