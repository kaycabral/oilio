'use server'

import { rememberLastUnit } from '@/shared/db/pg/users-store'
import { listAccessibleUnits, setActiveUnitCookie } from '@/shared/org/active-unit'
import { requireOrgCtx } from '@/shared/org/membership'

export type SetActiveUnitResult = { ok: true } | { ok: false; error: string }

export async function setActiveUnit(unitId: string): Promise<SetActiveUnitResult> {
  const result = await requireOrgCtx()
  if (!result.ok) return { ok: false, error: result.error }

  const { membership } = result.ctx
  if (membership.rlsUnitScope) {
    return { ok: false, error: 'Member is locked to a single unit' }
  }

  const units = await listAccessibleUnits(membership)
  if (!units.some((u) => u.id === unitId)) {
    return { ok: false, error: 'Unit not accessible' }
  }

  await setActiveUnitCookie(unitId)
  await rememberLastUnit(membership.userId, membership.orgId, unitId)

  return { ok: true }
}
