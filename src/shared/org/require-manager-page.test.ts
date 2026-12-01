import { defaultPermissionsForRole, type Role } from '@/domain'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getUserById: vi.fn(),
  readUnderRls: vi.fn<() => Promise<Record<string, unknown>[]>>(),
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
  return { sessionDb: () => Promise.resolve(fakeDb(() => mocks.readUnderRls())) }
})
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
}))

import { requireManagerPage } from './membership'

const ORG = 'org-1'
const UID = 'user-1'

function membershipRow(role: Role): Record<string, unknown> {
  return {
    org_id: ORG,
    id: `${ORG}_${UID}`,
    user_id: UID,
    last_event_version: 1,
    role,
    status: 'active',
    rls_unit_scope: null,
    invited_by: null,
    joined_at: '2026-01-01T00:00:00.000Z',
    permissions: defaultPermissionsForRole(role),
    updated_at: '2026-01-01T00:00:00.000Z',
  }
}

function signedInAs(role: Role): void {
  mocks.getSessionUser.mockResolvedValue({ uid: UID, emailVerified: true })
  mocks.getUserById.mockResolvedValue({ uid: UID, currentOrgId: ORG })
  mocks.readUnderRls.mockResolvedValue([membershipRow(role)])
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.isSupabaseConfigured.mockReturnValue(true)
})

describe('requireManagerPage', () => {
  it('lets an owner through, returning the ctx', async () => {
    signedInAs('owner')
    const ctx = await requireManagerPage()
    expect(ctx.membership.role).toBe('owner')
    expect(ctx.session.uid).toBe(UID)
  })

  it('lets a manager through', async () => {
    signedInAs('manager')
    const ctx = await requireManagerPage()
    expect(ctx.membership.role).toBe('manager')
  })

  it('redirects a receptionist to /agenda (the leak this closes)', async () => {
    signedInAs('receptionist')
    await expect(requireManagerPage()).rejects.toThrow('NEXT_REDIRECT:/agenda')
  })

  it('redirects a memberOperation to /agenda', async () => {
    signedInAs('member_operator')
    await expect(requireManagerPage()).rejects.toThrow('NEXT_REDIRECT:/agenda')
  })

  it('honors a custom not-manager destination', async () => {
    signedInAs('receptionist')
    await expect(requireManagerPage('/dashboard')).rejects.toThrow('NEXT_REDIRECT:/dashboard')
  })

  it('redirects to /login when not signed in (never reaches the role check)', async () => {
    mocks.getSessionUser.mockResolvedValue(null)
    await expect(requireManagerPage()).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  it('redirects to /onboarding when there is no active org', async () => {
    mocks.getSessionUser.mockResolvedValue({ uid: UID, emailVerified: true })
    mocks.getUserById.mockResolvedValue({ uid: UID, currentOrgId: null })
    await expect(requireManagerPage()).rejects.toThrow('NEXT_REDIRECT:/onboarding')
  })

  it('redirects home when auth is not configured', async () => {
    mocks.isSupabaseConfigured.mockReturnValue(false)
    await expect(requireManagerPage()).rejects.toThrow('NEXT_REDIRECT:/')
  })
})
