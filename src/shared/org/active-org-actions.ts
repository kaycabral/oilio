'use server'

import { getSessionUser } from '@/shared/auth/session'
import { patchUser, rememberLastUnit } from '@/shared/db/users'
import { setActiveUnitCookie, unitForOrgSwitch } from '@/shared/org/active-unit'
import { getUserMemberships } from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { revalidatePath } from 'next/cache'

export type SetActiveOrgResult =
  { ok: true; orgName: string; unitName: string | null } | { ok: false; error: string }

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

  const unit = await unitForOrgSwitch(membership)
  await setActiveUnitCookie(unit?.id ?? null)
  if (unit) await rememberLastUnit(session.uid, orgId, unit.id)
  revalidatePath('/', 'layout')

  const org = await getOrg(orgId)
  return { ok: true, orgName: org?.name ?? '', unitName: unit?.name ?? null }
}
