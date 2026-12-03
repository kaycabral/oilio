import {
  canManageOrg,
  normalizeCatalogItemKind,
  type CatalogItem,
  type CatalogItemKind,
  type Category,
  type MemberOperation,
  type StoredUnit,
} from '@/domain'
import {
  filterCatalogItems,
  isOfferedInUnit,
  normalizeKindFilter,
} from '@/features/catalog/core/catalog-item-form'
import { getCatalogItemById, listCatalogItems } from '@/shared/db/catalog-item-read'
import { resolveListSurfaceState, type ListSurfaceState } from '@/shared/list/list-page-state'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { listCategoriesForOrg } from '@/shared/org/category-read'
import {
  attachCanDelete,
  catalogItemHasActiveReference,
  type WithCanDelete,
} from '@/shared/org/delete-guard'
import { listActiveMemberOperationsForOrg } from '@/shared/org/member-operation-read'
import { requireCapabilityPage } from '@/shared/org/membership'
import { listStoredUnitsForOrg } from '@/shared/org/unit-read'
import { notFound } from 'next/navigation'
import 'server-only'

export type CatalogPageData = {
  items: WithCanDelete<CatalogItem & { id: string }>[]
  categories: (Category & { id: string })[]
  categoryLabelById: Map<string, string>
  kindFilter: 'all' | CatalogItemKind
  categoryFilter: string
  searchQuery: string
  createKind: CatalogItemKind
  canManage: boolean
  canDelete: boolean
  state: ListSurfaceState
  createForm: CatalogCreateFormData | null
  openCreate: boolean
}

export type CatalogCreateFormData = {
  units: StoredUnit[]
  categories: Category[]
  memberOperations: MemberOperation[]
}

export async function loadCatalogPage(rawParams: {
  kind?: string
  categoryId?: string
  q?: string
  new?: string
}): Promise<CatalogPageData> {
  const ctx = await requireCapabilityPage('canManageCatalog')

  const canManage = canManageOrg(ctx.membership.role)
  const canDelete = ctx.membership.role === 'owner'

  const kindFilter = normalizeKindFilter(rawParams.kind)
  const categoryFilter = rawParams.categoryId ?? ''
  const searchQuery = rawParams.q ?? ''
  const searchTerm = searchQuery.trim().toLowerCase()

  const [catalogItems, allCategories, createForm, { activeUnitId }] = await Promise.all([
    listCatalogItems(ctx.membership.orgId),
    listCategoriesForOrg(ctx.membership.orgId),
    canManage ? loadCatalogCreateForm(ctx.membership.orgId) : Promise.resolve(null),
    resolveActiveUnit(ctx.membership),
  ])

  const allItems = catalogItems.filter((it) => !it.archivedAt && isOfferedInUnit(it, activeUnitId))
  const categories = allCategories.filter((c) => !c.archivedAt)

  const categoryLabelById = new Map(categories.map((c) => [c.id, c.name]))

  const byKindAndCategory = filterCatalogItems(allItems, kindFilter, categoryFilter)
  const filtered = searchTerm
    ? byKindAndCategory.filter((it) => it.name.toLowerCase().includes(searchTerm))
    : byKindAndCategory
  const items = await attachCanDelete(filtered, (id) =>
    catalogItemHasActiveReference(ctx.membership.orgId, id),
  )

  const requestedKind = rawParams.new
  const openCreate = createForm !== null && requestedKind !== undefined
  const createKind: CatalogItemKind = normalizeCatalogItemKind(
    requestedKind || (kindFilter === 'product' ? 'product' : 'service'),
  )

  const state = resolveListSurfaceState({
    hasAnyData: allItems.length > 0,
    visibleCount: items.length,
  })

  return {
    items,
    categories,
    categoryLabelById,
    kindFilter,
    categoryFilter,
    searchQuery,
    createKind,
    canManage,
    canDelete,
    state,
    createForm,
    openCreate,
  }
}

async function loadCatalogMasterData(
  orgId: string,
): Promise<{ units: StoredUnit[]; categories: Category[] }> {
  const [allUnits, allCategories] = await Promise.all([
    listStoredUnitsForOrg(orgId),
    listCategoriesForOrg(orgId),
  ])
  const units = allUnits.filter((u) => !u.archivedAt)
  const categories = allCategories.filter((c) => !c.archivedAt)
  return { units, categories }
}

async function loadCatalogCreateForm(orgId: string): Promise<CatalogCreateFormData> {
  const [{ units, categories }, memberOperations] = await Promise.all([
    loadCatalogMasterData(orgId),
    listActiveMemberOperationsForOrg(orgId),
  ])
  return { units, categories, memberOperations }
}

export type EditCatalogItemPageData = {
  item: CatalogItem & { id: string }
  units: StoredUnit[]
  categories: Category[]
  memberOperations: MemberOperation[]
  canDelete: boolean
  removable: boolean
}

export async function loadEditCatalogItemPage(itemId: string): Promise<EditCatalogItemPageData> {
  const ctx = await requireCapabilityPage('canManageCatalog')

  const orgId = ctx.membership.orgId
  const [item, form, referenced] = await Promise.all([
    getCatalogItemById(orgId, itemId),
    loadCatalogCreateForm(orgId),
    catalogItemHasActiveReference(orgId, itemId),
  ])
  if (!item) notFound()
  return { item, ...form, canDelete: ctx.membership.role === 'owner', removable: !referenced }
}
