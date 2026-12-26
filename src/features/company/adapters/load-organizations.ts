import { type Membership, type Org, type Unit } from '@/domain'
import {
  attachCanDelete,
  unitHasActiveReference,
  type WithCanDelete,
} from '@/shared/org/delete-guard'
import { getOrg } from '@/shared/org/org'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import 'server-only'

export type OrganizationsData = {
  org: Org
  units: WithCanDelete<Unit>[]
  canManage: boolean
  canDelete: boolean
}

export async function loadOrganizationsData(
  membership: Membership,
): Promise<OrganizationsData | null> {
  const org = await getOrg(membership.orgId)
  if (!org) return null

  const storedUnits = await listUnitsForOrg(membership.orgId)
  const units = await attachCanDelete(storedUnits, (id) =>
    unitHasActiveReference(membership.orgId, id),
  )

  const canManage = membership.accessKind === 'owner' || membership.accessKind === 'manager'
  const canDelete = membership.permissions.canManageOperators
  return { org, units, canManage, canDelete }
}
