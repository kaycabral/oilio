import { canAccessUnit, type Membership, type Unit } from '@/domain'
import { getLastUnitId } from '@/shared/db/users'
import { pickRememberedUnit } from '@/shared/org/remembered-unit'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import { cookies } from 'next/headers'
import 'server-only'

export const ACTIVE_UNIT_COOKIE_NAME = 'activeUnitId'

export const ACTIVE_UNIT_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365

export async function setActiveUnitCookie(unitId: string | null): Promise<void> {
  const cookieStore = await cookies()
  if (unitId === null) {
    cookieStore.delete(ACTIVE_UNIT_COOKIE_NAME)
    return
  }
  cookieStore.set(ACTIVE_UNIT_COOKIE_NAME, unitId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ACTIVE_UNIT_COOKIE_MAX_AGE_S,
  })
}

export type ActiveUnitContext = {
  units: Unit[]
  activeUnitId: string | null
}

export async function needsUnitSelection(membership: Membership): Promise<boolean> {
  const units = await listAccessibleUnits(membership)
  if (units.length < 2) return false
  return (await preferredUnitId(membership, units)) === null
}

async function preferredUnitId(
  membership: Membership,
  units: readonly Unit[],
): Promise<string | null> {
  const cookieStore = await cookies()
  const cookieUnitId = cookieStore.get(ACTIVE_UNIT_COOKIE_NAME)?.value ?? null
  const lastUnitId = await getLastUnitId(membership.userId, membership.orgId)
  return pickRememberedUnit(units, [cookieUnitId, lastUnitId])
}

export async function listAccessibleUnits(membership: Membership): Promise<Unit[]> {
  const allUnits = await listUnitsForOrg(membership.orgId)

  return allUnits.filter((u) => canAccessUnit(membership, u.id))
}

export async function resolveActiveUnit(membership: Membership): Promise<ActiveUnitContext> {
  const units = await listAccessibleUnits(membership)

  if (units.length === 0) {
    return { units, activeUnitId: null }
  }

  const preferred = await preferredUnitId(membership, units)
  return { units, activeUnitId: preferred ?? units[0]?.id ?? null }
}

export async function unitForOrgSwitch(membership: Membership): Promise<Unit | null> {
  const units = await listAccessibleUnits(membership)
  const lastUnitId = await getLastUnitId(membership.userId, membership.orgId)
  const chosenId = pickRememberedUnit(units, [lastUnitId]) ?? units[0]?.id
  return units.find((u) => u.id === chosenId) ?? null
}
