'use server'

import { getSessionUser } from '@/shared/auth/session'
import { patchUser, rememberLastUnit } from '@/shared/db/pg/users-store'
import { setActiveUnitCookie, unitForOrgSwitch } from '@/shared/org/active-unit'
import { getUserMemberships } from '@/shared/org/membership'

export type SetActiveOrgResult = { ok: true } | { ok: false; error: string }

export async function setActiveOrg(orgId: string): Promise<SetActiveOrgResult> {
  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Not signed in' }
  if (!session.emailVerified) return { ok: false, error: 'Email not verified' }

  const memberships = await getUserMemberships(session.uid)
  const membership = memberships.find((m) => m.orgId === orgId)
  if (!membership) {
    return { ok: false, error: 'Org not accessible' }
  }

  await patchUser(session.uid, { current_org_id: orgId }, new Date().toISOString())

  const unitId = await unitForOrgSwitch(membership)
  await setActiveUnitCookie(unitId)
  if (unitId) await rememberLastUnit(session.uid, orgId, unitId)

  return { ok: true }
}
