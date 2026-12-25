import {
  catalogSearchFields,
  isCatalogProduct,
  matchesSearch,
  normalizeCatalogItemKind,
  searchWords,
  type CatalogItem,
  type CatalogItemKind,
  type Category,
  type MemberOperation,
  type StoredUnit,
} from '@/domain'
import {
  gtinsInBase,
  gtinsKnownInBase,
  orgDerivesTaxation,
  orgInvoicesGoods,
} from '@/features/catalog/adapters/product-invoicing'
import { filterCatalogItems, normalizeKindFilter } from '@/features/catalog/core/catalog-item-form'
import {
  matchesStatus,
  normalizeStatusFilter,
  type CatalogStatusFilter,
} from '@/features/catalog/core/catalog-status'
import { getCatalogItemById, listCatalogItems } from '@/shared/db/catalog-item-read'
import { resolveListSurfaceState, type ListSurfaceState } from '@/shared/list/list-page-state'
import { paginate } from '@/shared/list/paginate'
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
import 'server-only'

export type CatalogPageData = {
  items: WithCanDelete<CatalogItem & { id: string }>[]
  page: number
  pageCount: number
  categories: (Category & { id: string })[]
  categoryLabelById: Map<string, string>
  kindFilter: 'all' | CatalogItemKind
  categoryFilter: string
  statusFilter: CatalogStatusFilter | 'all'
  searchQuery: string
  createKind: CatalogItemKind
  canManage: boolean
  canDelete: boolean
  state: ListSurfaceState
  createForm: CatalogCreateFormData | null
  openCreate: boolean
  editItem: WithCanDelete<CatalogItem & { id: string }> | null
}

export type CatalogCreateFormData = {
  units: StoredUnit[]
  categories: Category[]
  memberOperations: MemberOperation[]
  invoicesGoods: boolean
  derivesTaxation: boolean
  baseGtins: string[]
  lockedGtins: string[]
}

export async function loadCatalogPage(rawParams: {
  kind?: string
  categoryId?: string
  status?: string
  q?: string
  page?: string
  new?: string
  edit?: string
}): Promise<CatalogPageData> {
  const ctx = await requireCapabilityPage('canManageCatalog')

  const canManage = ctx.membership.permissions.canManageCatalog
  const canDelete = ctx.membership.permissions.canManageCatalog

  const kindFilter = normalizeKindFilter(rawParams.kind)
  const categoryFilter = rawParams.categoryId ?? ''
  const statusFilter = normalizeStatusFilter(rawParams.status)
  const searchQuery = rawParams.q ?? ''
  const words = searchWords(searchQuery)

  const { activeUnitId } = await resolveActiveUnit(ctx.membership)
  const [catalogItems, allCategories, createForm] = await Promise.all([
    activeUnitId === null
      ? Promise.resolve([])
      : listCatalogItems(ctx.membership.orgId, {
          unitIds: [activeUnitId],
          excludeArchived: true,
        }),
    listCategoriesForOrg(ctx.membership.orgId),
    canManage ? loadCatalogCreateForm(ctx.membership.orgId) : Promise.resolve(null),
  ])

  const allItems = catalogItems.filter((it) => !it.archivedAt)
  const categories = allCategories.filter((c) => !c.archivedAt)

  const categoryLabelById = new Map(categories.map((c) => [c.id, c.name]))

  const byKindAndCategory = filterCatalogItems(allItems, kindFilter, categoryFilter)
  const filtered = byKindAndCategory.filter(
    (it) =>
      matchesStatus(it, statusFilter, activeUnitId) &&
      matchesSearch(words, catalogSearchFields(it)),
  )
  const { pageItems, page, pageCount } = paginate(filtered, rawParams.page)
  const items = await attachCanDelete(pageItems, (id) =>
    catalogItemHasActiveReference(ctx.membership.orgId, id),
  )

  const requestedKind = rawParams.new
  const openCreate = createForm !== null && requestedKind !== undefined
  const createKind: CatalogItemKind = normalizeCatalogItemKind(
    requestedKind || (kindFilter === 'product' ? 'product' : 'service'),
  )

  const editItem =
    createForm !== null && rawParams.edit
      ? await loadEditableItem(ctx.membership.orgId, rawParams.edit, activeUnitId)
      : null

  const listedGtins = [...pageItems, ...(editItem ? [editItem] : [])].map((it) =>
    isCatalogProduct(it) ? it.gtin14 : null,
  )
  const [baseGtins, lockedGtins] = createForm
    ? await Promise.all([gtinsKnownInBase(listedGtins), gtinsInBase(listedGtins)])
    : [[], []]

  const state = resolveListSurfaceState({
    hasAnyData: allItems.length > 0,
    visibleCount: filtered.length,
  })

  return {
    items,
    page,
    pageCount,
    categories,
    categoryLabelById,
    kindFilter,
    categoryFilter,
    statusFilter,
    searchQuery,
    createKind,
    canManage,
    canDelete,
    state,
    createForm: createForm ? { ...createForm, baseGtins, lockedGtins } : null,
    openCreate,
    editItem,
  }
}

async function loadEditableItem(
  orgId: string,
  itemId: string,
  activeUnitId: string | null,
): Promise<WithCanDelete<CatalogItem & { id: string }> | null> {
  const [item, referenced] = await Promise.all([
    getCatalogItemById(orgId, itemId),
    catalogItemHasActiveReference(orgId, itemId),
  ])
  if (!item || item.archivedAt || item.unitId !== activeUnitId) return null
  return { ...item, canDelete: !referenced }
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

export async function loadCatalogCreateForm(orgId: string): Promise<CatalogCreateFormData> {
  const [{ units, categories }, memberOperations, invoicesGoods, derivesTaxation] =
    await Promise.all([
      loadCatalogMasterData(orgId),
      listActiveMemberOperationsForOrg(orgId),
      orgInvoicesGoods(orgId),
      orgDerivesTaxation(orgId),
    ])
  return {
    units,
    categories,
    memberOperations,
    invoicesGoods,
    derivesTaxation,
    baseGtins: [],
    lockedGtins: [],
  }
}
