import { defaultPermissionsForRole, type AccessKind } from '@/domain'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getUserById: vi.fn(),
  readRows: vi.fn<() => Promise<Record<string, unknown>[]>>(),
  isSupabaseConfigured: vi.fn(() => true),
}))

vi.mock('@/shared/auth/session', () => ({ getSessionUser: mocks.getSessionUser }))
vi.mock('@cbrl/supabase', () => ({ isSupabaseConfigured: mocks.isSupabaseConfigured }))
vi.mock('@/shared/db/users', () => ({
  getUserById: mocks.getUserById,
  getUsersByIds: vi.fn(),
}))
vi.mock('@/shared/db/client', async () => {
  const { fakeDb } = await import('@/shared/db/test/fake-db')
  return { sessionDb: () => Promise.resolve(fakeDb(() => mocks.readRows())) }
})
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
}))

import { requireCapabilityPage } from './membership'

const ORG = 'org-1'
const UID = 'user-1'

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

function signedInAs(role: AccessKind, permissions: Record<string, boolean> = {}): void {
  mocks.getSessionUser.mockResolvedValue({ uid: UID, emailVerified: true })
  mocks.getUserById.mockResolvedValue({ uid: UID, currentOrgId: ORG })
  const row = membershipRow(role)
  mocks.readRows.mockResolvedValue([
    { ...row, permissions: { ...defaultPermissionsForRole(role), ...permissions } },
  ])
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.isSupabaseConfigured.mockReturnValue(true)
})

describe('requireCapabilityPage', () => {
  it('lets an owner through, returning the ctx', async () => {
    signedInAs('owner')
    const ctx = await requireCapabilityPage('canViewFinancials')
    expect(ctx.membership.accessKind).toBe('owner')
    expect(ctx.session.uid).toBe(UID)
  })

  it('lets a manager through', async () => {
    signedInAs('manager')
    const ctx = await requireCapabilityPage('canViewFinancials')
    expect(ctx.membership.accessKind).toBe('manager')
  })

  it('redirects a receptionist to /agenda (the leak this closes)', async () => {
    signedInAs('receptionist')
    await expect(requireCapabilityPage('canViewFinancials')).rejects.toThrow(
      'NEXT_REDIRECT:/agenda',
    )
  })

  it('redirects a memberOperation to /agenda', async () => {
    signedInAs('member_operator')
    await expect(requireCapabilityPage('canViewFinancials')).rejects.toThrow(
      'NEXT_REDIRECT:/agenda',
    )
  })

  it('follows the permission, not the role: a receptionist granted finance gets in', async () => {
    signedInAs('receptionist', { canViewFinancials: true })
    const ctx = await requireCapabilityPage('canViewFinancials')
    expect(ctx.membership.accessKind).toBe('receptionist')
  })

  it('keeps a manager whose role lost finance out', async () => {
    signedInAs('manager', { canViewFinancials: false })
    await expect(requireCapabilityPage('canViewFinancials')).rejects.toThrow(
      'NEXT_REDIRECT:/agenda',
    )
  })

  it('honors a custom not-manager destination', async () => {
    signedInAs('receptionist')
    await expect(requireCapabilityPage('canViewFinancials', '/dashboard')).rejects.toThrow(
      'NEXT_REDIRECT:/dashboard',
    )
  })

  it('redirects to /login when not signed in (never reaches the role check)', async () => {
    mocks.getSessionUser.mockResolvedValue(null)
    await expect(requireCapabilityPage('canViewFinancials')).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  it('redirects to /onboarding when there is no active org', async () => {
    mocks.getSessionUser.mockResolvedValue({ uid: UID, emailVerified: true })
    mocks.getUserById.mockResolvedValue({ uid: UID, currentOrgId: null })
    await expect(requireCapabilityPage('canViewFinancials')).rejects.toThrow(
      'NEXT_REDIRECT:/onboarding',
    )
  })

  it('redirects home when auth is not configured', async () => {
    mocks.isSupabaseConfigured.mockReturnValue(false)
    await expect(requireCapabilityPage('canViewFinancials')).rejects.toThrow('NEXT_REDIRECT:/')
  })
})
