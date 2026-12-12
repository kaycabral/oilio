'use server'

import {
  catalogEntries,
  customerEntries,
  type SearchEntry,
} from '@/features/search/core/search-index'
import { listCatalogItems } from '@/shared/db/catalog-item-read'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { listActiveCustomersInUnit } from '@/shared/org/customer-read'
import { hasMembershipCapability, requireOrgCtx } from '@/shared/org/membership'
import { withActionContext } from '@cbrl/log'

/** @remarks What the global search can find for the signed-in member: the unit's catalog (price check) for whoever sells or manages it, inactive items included for managers, and the unit's customers for the front desk. Loaded when the search opens. */
export const loadSearchIndex = withActionContext(async (): Promise<SearchEntry[]> => {
  const result = await requireOrgCtx()
  if (!result.ok) return []
  const { membership } = result.ctx
  const orgId = membership.orgId
  const canManageCatalog = hasMembershipCapability(membership, 'canManageCatalog')
  const seesCatalog = canManageCatalog || hasMembershipCapability(membership, 'canCharge')
  const seesCustomers = hasMembershipCapability(membership, 'canManageCustomers')
  if (!seesCatalog && !seesCustomers) return []

  const { activeUnitId } = await resolveActiveUnit(membership)
  const [items, customers] = await Promise.all([
    seesCatalog && activeUnitId !== null
      ? listCatalogItems(orgId, { activeOnly: !canManageCatalog, unitIds: [activeUnitId] })
      : Promise.resolve([]),
    seesCustomers ? listActiveCustomersInUnit(orgId, activeUnitId) : Promise.resolve([]),
  ])
  return [...catalogEntries(items, activeUnitId, canManageCatalog), ...customerEntries(customers)]
})
