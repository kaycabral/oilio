import { type Customer } from '@/domain'
import {
  countProfileGaps,
  filterByProfileGaps,
  parseProfileGaps,
  profileGaps,
  type ProfileGap,
} from '@/features/customers/core/profile-gaps'
import { searchCustomers } from '@/features/customers/core/search-customers'
import { sessionDb } from '@/shared/db/client'
import { chunkIds, must, uniqueIds } from '@/shared/db/query'
import { resolveListSurfaceState, type ListSurfaceState } from '@/shared/list/list-page-state'
import { paginate } from '@/shared/list/paginate'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { listActiveCustomersForOrg, listCustomerIdsInUnit } from '@/shared/org/customer-read'
import { requireCapabilityPage } from '@/shared/org/membership'
import 'server-only'

export type CustomersPageData = {
  customers: Customer[]
  page: number
  pageCount: number
  searchQuery: string
  gapFilter: ProfileGap[]
  gapCounts: Record<ProfileGap, number>
  canDelete: boolean
  state: ListSurfaceState
}

type ProfileRow = {
  uid: string
  email: string | null
  tax_identity: unknown
  address: unknown
  anonymized_at: string | null
}

async function loadProfileRows(userIds: readonly string[]): Promise<Map<string, ProfileRow>> {
  const unique = uniqueIds(userIds)
  if (unique.length === 0) return new Map()
  const db = await sessionDb()
  const pages = await Promise.all(
    chunkIds(unique).map(async (ids) =>
      must(
        await db
          .from('users')
          .select('uid, email, tax_identity, address, anonymized_at')
          .in('uid', ids),
      ),
    ),
  )
  return new Map(pages.flat().map((row) => [row.uid, row] as const))
}

function gapsByCustomer(
  customers: readonly Customer[],
  rows: Map<string, ProfileRow>,
): Map<string, ProfileGap[]> {
  return new Map(
    customers.map((c) => {
      const row = rows.get(c.userId)
      const gaps = row
        ? profileGaps({
            mobile: c.mobile,
            birthDate: c.birthDate,
            email: row.email,
            taxIdentity: row.tax_identity,
            address: row.address,
            anonymized: row.anonymized_at !== null,
          })
        : []
      return [c.id, gaps] as const
    }),
  )
}

export async function loadCustomersPage(
  rawParams: { q?: string; page?: string; missing?: string } = {},
): Promise<CustomersPageData> {
  const ctx = await requireCapabilityPage('canManageCustomers')

  const canDelete = ctx.membership.permissions.canManageCustomers
  const searchQuery = rawParams.q ?? ''
  const gapFilter = parseProfileGaps(rawParams.missing)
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
  const searched =
    searchQuery.trim() === '' ? unitCustomers : searchCustomers(allCustomers, searchQuery)
  const gaps = gapsByCustomer(
    allCustomers,
    await loadProfileRows(allCustomers.map((c) => c.userId)),
  )
  const gapsOf = (c: Customer) => gaps.get(c.id) ?? []
  const visible = filterByProfileGaps(searched, gapsOf, gapFilter)
  const gapCounts = countProfileGaps(unitCustomers, gapsOf)
  const state = resolveListSurfaceState({
    hasAnyData: unitCustomers.length > 0 || allCustomers.length > 0,
    visibleCount: visible.length,
  })

  const { pageItems: customers, page, pageCount } = paginate(visible, rawParams.page)

  return { customers, page, pageCount, searchQuery, gapFilter, gapCounts, canDelete, state }
}
