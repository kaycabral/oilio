import type { Membership, Org, Unit } from '@/domain'
import {
  attachCanDelete,
  unitHasActiveReference,
  type WithCanDelete,
} from '@/shared/org/delete-guard'
import { listAccessibleOrgs } from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import type { OrgOption } from '@/shared/org/org-context'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import 'server-only'

export type OrganizationsData = {
  org: Org
  units: WithCanDelete<Unit>[]
  orgs: OrgOption[]
  canManage: boolean
  canDelete: boolean
}

export async function loadOrganizationsData(
  membership: Membership,
  uid: string,
): Promise<OrganizationsData | null> {
  const org = await getOrg(membership.orgId)
  if (!org) return null

  const [storedUnits, orgs] = await Promise.all([
    listUnitsForOrg(membership.orgId),
    listAccessibleOrgs(uid),
  ])

  const units = await attachCanDelete(storedUnits, (id) =>
    unitHasActiveReference(membership.orgId, id),
  )

  const canManage = membership.role === 'owner' || membership.role === 'manager'
  const canDelete = membership.role === 'owner'
  return { org, units, orgs, canManage, canDelete }
}
