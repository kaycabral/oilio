import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  patchUser: vi.fn<(uid: string, patch: unknown, updatedAt: string) => Promise<boolean>>(),
  listLinkedOrgIds: vi.fn<(uid: string) => Promise<string[]>>(),
  getUserById: vi.fn<(uid: string) => Promise<{ currentOrgId: string | null } | null>>(),
  eraseCustomerCascadeInOrg:
    vi.fn<(orgId: string, userId: string) => Promise<{ hadActiveSubscription: boolean }>>(),
  deleteMemberOperationPii: vi.fn<(orgId: string, id: string) => Promise<void>>(),
  deleteInvitePii: vi.fn<(orgId: string, id: string) => Promise<void>>(),
  logPiiAudit: vi.fn<(event: string, payload: unknown) => void>(),
  rows: vi.fn<(table: string) => Record<string, unknown>[]>(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/shared/db/client', async () => {
  const { fakeDb } = await import('@/shared/db/test/fake-db')
  return { sessionDb: () => Promise.resolve(fakeDb((q) => mocks.rows(q.table))) }
})
vi.mock('@/shared/db/users', () => ({
  patchUser: mocks.patchUser,
  getUserById: mocks.getUserById,
}))
vi.mock('@/shared/identity/org-links', () => ({ listLinkedOrgIds: mocks.listLinkedOrgIds }))
vi.mock('@/shared/privacy/erase-customer-cascade', () => ({
  eraseCustomerCascadeInOrg: mocks.eraseCustomerCascadeInOrg,
}))
vi.mock('@/shared/org/member-operation-read', () => ({
  deleteMemberOperationPii: mocks.deleteMemberOperationPii,
}))
vi.mock('@/shared/org/invite-read', () => ({ deleteInvitePii: mocks.deleteInvitePii }))
vi.mock('@/shared/privacy/pii-audit', () => ({ logPiiAudit: mocks.logPiiAudit }))

import { anonymizationColumnPatch, anonymizeAccount } from './anonymize-account'

const NOW = '2026-12-01T12:00:00.000Z'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listLinkedOrgIds.mockResolvedValue(['org-linked'])
  mocks.getUserById.mockResolvedValue({ currentOrgId: 'org-current' })
  mocks.eraseCustomerCascadeInOrg.mockResolvedValue({ hadActiveSubscription: false })
  mocks.patchUser.mockResolvedValue(true)
  mocks.rows.mockImplementation((table) => {
    if (table === 'memberships') return [{ org_id: 'org-member' }]
    if (table === 'member_operations') return [{ id: 'mo-1' }]
    if (table === 'invites') return [{ id: 'inv-1' }]
    return []
  })
})

describe('anonymizationColumnPatch', () => {
  it('nulls every PII column and stamps anonymized_at, in place', () => {
    expect(anonymizationColumnPatch(NOW)).toEqual({
      display_name: null,
      mobile: null,
      email: null,
      birth_date: null,
      tax_identity: null,
      address: null,
      bio: null,
      specialties: null,
      avatar_url: null,
      anonymized_at: NOW,
    })
  })
})

describe('anonymizeAccount', () => {
  it('is a no-op without a subject', async () => {
    expect(await anonymizeAccount('')).toEqual({
      scrubbedAccount: false,
      scrubbedPiiDocs: 0,
      hadActiveSubscription: false,
    })
    expect(mocks.patchUser).not.toHaveBeenCalled()
  })

  it('cascades every org the subject touches, scrubs org PII and anonymizes the user row', async () => {
    mocks.eraseCustomerCascadeInOrg.mockImplementation((orgId) =>
      Promise.resolve({ hadActiveSubscription: orgId === 'org-member' }),
    )

    const result = await anonymizeAccount('user-1')

    expect(mocks.eraseCustomerCascadeInOrg.mock.calls.map(([orgId]) => orgId).sort()).toEqual([
      'org-current',
      'org-linked',
      'org-member',
    ])
    expect(mocks.deleteMemberOperationPii).toHaveBeenCalledTimes(3)
    expect(mocks.deleteInvitePii).toHaveBeenCalledTimes(3)
    const [uid, patch] = mocks.patchUser.mock.calls[0] ?? []
    expect(uid).toBe('user-1')
    expect(patch).toMatchObject({ mobile: null, email: null, birth_date: null })
    expect(mocks.logPiiAudit).toHaveBeenCalledWith('pii_anonymized', {
      orgId: null,
      subjectRef: 'user-1',
      scope: 'account',
    })
    expect(result).toEqual({
      scrubbedAccount: true,
      scrubbedPiiDocs: 6,
      hadActiveSubscription: true,
    })
  })

  it('reports an unscrubbed account (and no audit signal) when the user row is not visible', async () => {
    mocks.patchUser.mockResolvedValue(false)
    const result = await anonymizeAccount('user-1')
    expect(result.scrubbedAccount).toBe(false)
    expect(mocks.logPiiAudit).not.toHaveBeenCalled()
  })
})
