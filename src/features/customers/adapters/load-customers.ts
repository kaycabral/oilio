import { canManageOrg, type Customer } from '@/domain'
import { searchCustomers } from '@/features/customers/core/search-customers'
import { resolveListSurfaceState, type ListSurfaceState } from '@/shared/list/list-page-state'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { listActiveCustomersForOrg, listCustomerIdsInUnit } from '@/shared/org/customer-read'
import { requireCapabilityPage } from '@/shared/org/membership'
import 'server-only'

export type CustomersPageData = {
  customers: Customer[]
  searchQuery: string
  canDelete: boolean
  state: ListSurfaceState
}

export async function loadCustomersPage(
  rawParams: { q?: string } = {},
): Promise<CustomersPageData> {
  const ctx = await requireCapabilityPage('canManageCustomers')

  const canDelete = canManageOrg(ctx.membership.role)
  const searchQuery = rawParams.q ?? ''
  const orgId = ctx.membership.orgId
  const { activeUnitId } = await resolveActiveUnit(ctx.membership)
  const [orgCustomers, unitCustomerIds] = await Promise.all([
    listActiveCustomersForOrg(orgId),
    activeUnitId ? listCustomerIdsInUnit(orgId, activeUnitId) : Promise.resolve(null),
  ])
  const allCustomers = orgCustomers.sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
  )
  const unitCustomers = unitCustomerIds
    ? allCustomers.filter((c) => unitCustomerIds.has(c.id))
    : allCustomers
  const customers =
    searchQuery.trim() === '' ? unitCustomers : searchCustomers(allCustomers, searchQuery)
  const state = resolveListSurfaceState({
    hasAnyData: unitCustomers.length > 0 || allCustomers.length > 0,
    visibleCount: customers.length,
  })

  return { customers, searchQuery, canDelete, state }
}
