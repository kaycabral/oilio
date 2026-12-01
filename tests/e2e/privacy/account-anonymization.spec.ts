import type { StoredMemberOperation } from '@/domain'
import { memberOperationToRow } from '@/shared/db/mappers/member-operation'
import { must } from '@/shared/db/query'
import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { adminDb, rowRef, updateRows } from '../helpers/admin-db'
import {
  pgQueryProjection,
  pgReadProjection,
  seedAppointment,
  seedCustomerShadowForUser,
  seedInvite,
  seedMembershipFor,
  seedOrg,
  signInAndAttachSession,
  timestamptzToIso,
} from '../helpers/session'

async function readUserRow(uid: string): Promise<Record<string, unknown> | null> {
  const rows = await pgQueryProjection('users', 'uid', uid)
  return rows[0] ?? null
}

async function seedMemberOperationPiiFor(
  orgId: string,
  userId: string,
  unitIds: string[],
): Promise<string> {
  const pid = `e2e-prof-${userId}`
  const now = new Date().toISOString()
  const doc: StoredMemberOperation = {
    id: pid,
    orgId,
    userId,
    defaultCommission: null,
    unitIds: [...unitIds],
    catalogServiceIds: [],
    createdAt: now,
    updatedAt: now,
  }
  must(
    await adminDb()
      .from('member_operations')
      .insert({
        ...memberOperationToRow(doc),
        tax_identity: { kind: 'individual', taxId: '39053344705' },
      }),
  )
  return pid
}

async function setInviteAcceptedBy(orgId: string, inviteId: string, userId: string): Promise<void> {
  await updateRows('invites', { org_id: orgId, id: inviteId }, { accepted_by_uid: userId })
}

async function memberOperationPiiExists(orgId: string, id: string): Promise<boolean> {
  const row = await pgReadProjection('member_operations', rowRef(orgId, id))
  return row?.tax_identity != null
}

async function invitePiiExists(orgId: string, id: string): Promise<boolean> {
  const row = await pgReadProjection('invites', rowRef(orgId, id))
  return row?.mobile != null
}

async function seedRecordFor(orgId: string, unitId: string, userId: string): Promise<string> {
  const customerId = await seedCustomerShadowForUser(orgId, userId)
  return seedAppointment({
    orgId,
    unitId,
    memberOperationId: `e2e-prof-absent-${userId}`,
    customerId,
    serviceId: `e2e-svc-${userId}`,
    startAt: '2026-09-08T17:00:00.000Z',
    endAt: '2026-09-08T17:30:00.000Z',
    status: 'completed',
  })
}

async function anonymizeSelfViaUi(page: Page): Promise<void> {
  await page.goto('/settings/privacy')
  await expect(page.getByRole('heading', { name: 'Excluir minha conta inteira' })).toBeVisible()
  await page.getByRole('textbox').fill('EXCLUIR')
  await page.getByRole('button', { name: 'Excluir meus dados', exact: true }).click()
  await page.waitForURL('**/login', { timeout: 15_000 })
}

test.describe('account-level PII anonymization', () => {
  test('self-service erasure scrubs the global account + _pii; records keep userId; other accounts untouched', async ({
    context,
  }) => {
    const subject = await seedOrg({ memberOperationCount: 0 })
    await seedMemberOperationPiiFor(subject.orgId, subject.uid, subject.unitIds)
    const { inviteId } = await seedInvite({
      orgId: subject.orgId,
      mobile: '5511990003456',
      role: 'member_operator',
      invitedBy: subject.uid,
      status: 'accepted',
    })
    await setInviteAcceptedBy(subject.orgId, inviteId, subject.uid)
    const recordId = await seedRecordFor(subject.orgId, subject.unitIds[0]!, subject.uid)
    await seedMembershipFor(subject.orgId, `e2e-coowner-${subject.uid}`, { role: 'owner' })

    const other = await seedOrg({ memberOperationCount: 0 })
    const otherBefore = await readUserRow(other.uid)

    const before = await readUserRow(subject.uid)
    expect(before?.display_name).toBeTruthy()
    expect(await memberOperationPiiExists(subject.orgId, `e2e-prof-${subject.uid}`)).toBe(true)
    expect(await invitePiiExists(subject.orgId, inviteId)).toBe(true)

    await signInAndAttachSession(context, subject.email, subject.password)
    const page = await context.newPage()
    await anonymizeSelfViaUi(page)

    const after = await readUserRow(subject.uid)
    expect(after).not.toBeNull()
    expect(after?.display_name).toBeNull()
    expect(after?.mobile).toBeNull()
    expect(after?.email).toBeNull()
    expect(after?.birth_date).toBeNull()
    expect(timestamptzToIso(after?.anonymized_at)).toBeTruthy()

    const serialized = JSON.stringify(after)
    expect(serialized).not.toContain(subject.email)

    expect(await memberOperationPiiExists(subject.orgId, `e2e-prof-${subject.uid}`)).toBe(false)
    expect(await invitePiiExists(subject.orgId, inviteId)).toBe(false)

    const record = await pgReadProjection('appointments', rowRef(subject.orgId, recordId))
    expect(record?.customer_user_id).toEqual(subject.uid)

    expect(await readUserRow(other.uid)).toEqual(otherBefore)
  })

  test('anonymous customer (no account) is a no-op and never errors', async ({ context }) => {
    const subject = await seedOrg({ memberOperationCount: 0 })
    await signInAndAttachSession(context, subject.email, subject.password)
    const page = await context.newPage()
    await anonymizeSelfViaUi(page)
    const after = await readUserRow(subject.uid)
    expect(timestamptzToIso(after?.anonymized_at)).toBeTruthy()
  })
})
