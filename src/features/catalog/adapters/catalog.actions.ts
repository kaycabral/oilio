'use server'

import {
  type CatalogItem,
  type CatalogItemKind,
  type CatalogItemUnitOverride,
  type CatalogServiceItem,
  type MemberOperation,
  type Membership,
  type ProductFiscal,
  type ServicePriceVisibility,
  MeasureUnit,
  allowsFraction,
  isCatalogProduct,
  isCatalogService,
  normalizeCatalogItemKind,
  normalizeServicePriceVisibility,
  parseQuantityInput,
  roundQuantity,
  stockUnitFor,
  withStockAt,
} from '@/domain'
import {
  deleteCatalogItemRow,
  insertCatalogItem,
  patchCatalogItem,
  saveCatalogItem,
  setMemberOperationServices,
  toCatalogItem,
} from '@/features/catalog/adapters/catalog-item-write'
import {
  parseCommissionFromForm,
  parseUnitOverrides,
} from '@/features/catalog/core/catalog-item-form'
import {
  parseProductFiscalForm,
  parseServiceFiscalForm,
} from '@/features/catalog/core/product-fiscal'
import { assertFreeQuota } from '@/shared/billing/free-quota'
import { getCatalogItemById } from '@/shared/db/catalog-item-read'
import { isForeignKeyViolation } from '@/shared/db/errors'
import { newId } from '@/shared/db/new-id'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formCents, formString } from '@/shared/form-data'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getCategoryById } from '@/shared/org/category-read'
import { canDeleteCatalogItem } from '@/shared/org/delete-guard'
import {
  getMemberOperationById,
  listMemberOperationIdsForService,
} from '@/shared/org/member-operation-read'
import { listActiveOrgMemberships, requireCan } from '@/shared/org/membership'
import { listUnitIds } from '@/shared/org/unit-read'
import { catalogGtinFor } from '@/shared/product/product-enrichment'
import { revalidatePath } from 'next/cache'

export type CatalogItemMutationResult = { ok: true } | { ok: false; error: string }

async function attempt(write: () => Promise<void>): Promise<CatalogItemMutationResult> {
  try {
    await write()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

type StoredFields = 'id' | 'orgId' | 'archivedAt' | 'createdAt' | 'updatedAt'
type ServiceFields = Pick<CatalogServiceItem, 'durationMinutes' | 'requiredResources'> & {
  fiscal: ProductFiscal | null
}

type CatalogItemPayload = CatalogItem extends infer T
  ? T extends CatalogItem
    ? Omit<T, StoredFields>
    : never
  : never

async function orgCategoryExists(orgId: string, categoryId: string): Promise<boolean> {
  return (await getCategoryById(orgId, categoryId)) !== null
}

type UnitScope = {
  unitIds: string[]
  baseOverrides: Record<string, CatalogItemUnitOverride> | null
  overrideUnitIds: string[]
  stockUnitId: string
  baseStock: Record<string, number>
}

function mergeUnitOverrides(
  scope: UnitScope,
  parsed: Record<string, CatalogItemUnitOverride> | null,
): Record<string, CatalogItemUnitOverride> | null {
  const next: Record<string, CatalogItemUnitOverride> = { ...(scope.baseOverrides ?? {}) }
  for (const unitId of scope.overrideUnitIds) delete next[unitId]
  Object.assign(next, parsed ?? {})
  return Object.keys(next).length === 0 ? null : next
}

async function createUnitScope(
  membership: Membership,
): Promise<{ unitIds: string[]; activeUnitId: string | null } | string> {
  const { activeUnitId } = await resolveActiveUnit(membership)
  const unitIds = activeUnitId !== null ? [activeUnitId] : await listUnitIds(membership.orgId)
  if (unitIds.length === 0) {
    return 'Cadastre ao menos uma unidade em Unidades antes de criar itens.'
  }
  return { unitIds, activeUnitId }
}

function editUnitScope(existing: CatalogItem, activeUnitId: string | null): UnitScope {
  const unitIds = existing.unitIds ?? []
  const editsActiveOverride =
    activeUnitId !== null && unitIds.length > 1 && unitIds.includes(activeUnitId)
  return {
    unitIds,
    baseOverrides: existing.unitOverrides ?? null,
    overrideUnitIds: editsActiveOverride ? [activeUnitId] : [],
    stockUnitId: stockUnitFor(unitIds, activeUnitId),
    baseStock: isCatalogProduct(existing) ? existing.unitStock : {},
  }
}

function parseServiceFields(formData: FormData): ServiceFields | string {
  const duration = Number(formData.get('durationMinutes'))
  if (!Number.isFinite(duration) || duration <= 0 || duration > 24 * 60) {
    return 'Duração inválida (em minutos, > 0)'
  }
  const requiredResources = formString(formData, 'requiredResources')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  const fiscal = parseServiceFiscalForm(formData)
  if (typeof fiscal === 'string') return fiscal
  return { durationMinutes: Math.round(duration), requiredResources, fiscal }
}

async function parseCatalogItemForm(
  orgId: string,
  formData: FormData,
  scope: UnitScope,
): Promise<CatalogItemPayload | string> {
  const kind: CatalogItemKind = normalizeCatalogItemKind(formData.get('kind'))

  const name = formString(formData, 'name').trim()
  if (name.length < 2) return 'Nome é obrigatório'

  const categoryId = formString(formData, 'categoryId').trim() || null
  if (categoryId !== null && !(await orgCategoryExists(orgId, categoryId))) {
    return 'Categoria inválida ou inexistente'
  }

  const priceCents = formCents(formData, 'priceCents')
  if (priceCents === null) return 'Preço inválido'

  const commission = parseCommissionFromForm('commissionKind', 'commissionValue', formData)
  if (typeof commission === 'string') return commission

  const active = formData.get('active') === 'on'
  const publicVisible = formData.get('publicVisible') === 'on'
  const priceVisibility: ServicePriceVisibility = normalizeServicePriceVisibility(
    formData.get('priceVisibility'),
  )

  const overrides = parseUnitOverrides(formData, scope.overrideUnitIds)
  if (typeof overrides === 'string') return overrides
  const unitOverrides = mergeUnitOverrides(scope, overrides)

  const common = {
    name,
    categoryId,
    priceCents,
    commission,
    unitIds: scope.unitIds,
    unitOverrides,
    publicVisible,
    priceVisibility,
    active,
  }

  if (kind === 'service') {
    const fields = parseServiceFields(formData)
    return typeof fields === 'string' ? fields : { kind: 'service', ...common, ...fields }
  }

  const sku = formString(formData, 'sku').trim() || null
  const fiscalFields = parseProductFiscalForm(formData)
  if (typeof fiscalFields === 'string') return fiscalFields
  const measureUnitParsed = MeasureUnit.safeParse(formString(formData, 'measureUnit') || 'un')
  if (!measureUnitParsed.success) return 'Unidade de medida inválida'
  const measureUnit = measureUnitParsed.data
  const stock = parseQuantityInput(formString(formData, 'stock'))
  if (stock === null) return 'Estoque inválido'
  if (!allowsFraction(measureUnit) && !Number.isInteger(roundQuantity(stock))) {
    return 'Estoque deve ser inteiro para essa unidade'
  }
  return {
    kind: 'product',
    ...common,
    sku,
    ...fiscalFields,
    unitStock: withStockAt(scope.baseStock, scope.stockUnitId, roundQuantity(stock)),
    measureUnit,
    gtin14: null,
  }
}

function omitGtinFields(
  parsed: CatalogItemPayload & { kind: 'product' },
): Omit<CatalogItemPayload & { kind: 'product' }, 'gtin14'> {
  const { gtin14: _gtin14, ...rest } = parsed
  return rest
}

export async function createCatalogItem(formData: FormData): Promise<CatalogItemMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const quotaError = await assertFreeQuota(orgId, 'catalogItems')
  if (quotaError) return { ok: false, error: quotaError }
  const unitScope = await createUnitScope(r.ctx.membership)
  if (typeof unitScope === 'string') return { ok: false, error: unitScope }
  const parsed = await parseCatalogItemForm(orgId, formData, {
    unitIds: unitScope.unitIds,
    baseOverrides: null,
    overrideUnitIds: [],
    stockUnitId: stockUnitFor(unitScope.unitIds, unitScope.activeUnitId),
    baseStock: {},
  })
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const productFields =
    parsed.kind === 'product'
      ? { gtin14: await catalogGtinFor(orgId, formString(formData, 'gtin')) }
      : {}

  const id = newId()
  const memberOperationIds = parsed.kind === 'service' ? memberOperationIdsFromForm(formData) : null
  const links =
    memberOperationIds === null
      ? []
      : await planServiceMemberOperationLinks(
          orgId,
          linkTargetFor(id, parsed),
          memberOperationIds,
          unitScope.activeUnitId,
        )
  if (typeof links === 'string') return { ok: false, error: links }

  const now = new Date().toISOString()
  const item = toCatalogItem({
    id,
    orgId,
    ...parsed,
    ...productFields,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  })
  const created = await attempt(() => insertCatalogItem(item))
  if (!created.ok) return { ok: false, error: created.error }
  const linked = await applyServiceMemberOperationLinks(orgId, links)
  revalidatePath('/catalog')
  if (!linked.ok) return linked
  return { ok: true }
}

export async function updateCatalogItem(
  catalogItemId: string,
  formData: FormData,
): Promise<CatalogItemMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const [existing, { activeUnitId }] = await Promise.all([
    getCatalogItemById(orgId, catalogItemId),
    resolveActiveUnit(r.ctx.membership),
  ])
  if (!existing) return { ok: false, error: 'Item não encontrado' }
  const parsed = await parseCatalogItemForm(orgId, formData, editUnitScope(existing, activeUnitId))
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const changes = parsed.kind === 'product' ? omitGtinFields(parsed) : parsed
  const memberOperationIds =
    parsed.kind === 'service' && isCatalogService(existing)
      ? memberOperationIdsFromForm(formData)
      : null
  const links =
    memberOperationIds === null
      ? []
      : await planServiceMemberOperationLinks(
          orgId,
          linkTargetFor(catalogItemId, parsed),
          memberOperationIds,
          activeUnitId,
        )
  if (typeof links === 'string') return { ok: false, error: links }
  const updated = await attempt(() =>
    saveCatalogItem(
      toCatalogItem({ ...existing, ...changes, updatedAt: new Date().toISOString() }),
    ),
  )
  if (!updated.ok) return { ok: false, error: updated.error }
  const linked = await applyServiceMemberOperationLinks(orgId, links)
  revalidatePath('/catalog')
  revalidatePath(`/catalog/${catalogItemId}`)
  return linked
}

export async function deleteCatalogItem(catalogItemId: string): Promise<CatalogItemMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId

  if (!(await canDeleteCatalogItem(orgId, catalogItemId))) {
    return archiveCatalogItem(catalogItemId)
  }

  try {
    await deleteCatalogItemRow(orgId, catalogItemId)
  } catch (err) {
    if (isForeignKeyViolation(err)) return archiveCatalogItem(catalogItemId)
    return { ok: false as const, error: messageForCategory(classifyError(err)) }
  }
  revalidatePath('/catalog')
  return { ok: true }
}

export async function archiveCatalogItem(
  catalogItemId: string,
  archived = true,
): Promise<CatalogItemMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  if (!archived) {
    const quotaError = await assertFreeQuota(r.ctx.membership.orgId, 'catalogItems')
    if (quotaError) return { ok: false, error: quotaError }
  }
  const archivedAt = archived ? new Date().toISOString() : null
  const res = await attempt(() =>
    patchCatalogItem(r.ctx.membership.orgId, catalogItemId, { archived_at: archivedAt }),
  )
  if (!res.ok) return { ok: false, error: res.error }
  revalidatePath('/catalog')
  return { ok: true }
}

function nextCatalogServiceIdsFor(
  pro: MemberOperation,
  service: ServiceLinkTarget,
  should: boolean,
): { ids: string[] } | { error: string } {
  if (should) {
    const sharesUnit = (pro.unitIds ?? []).some((u) => service.unitSet.has(u))
    if (!sharesUnit) {
      const proName = pro.name || 'Profissional'
      return {
        error: `${proName} não atende em nenhuma unidade onde "${service.name}" é oferecido.`,
      }
    }
    return { ids: Array.from(new Set([...(pro.catalogServiceIds ?? []), service.id])) }
  }
  return { ids: (pro.catalogServiceIds ?? []).filter((s) => s !== service.id) }
}

type ServiceLinkTarget = { id: string; name: string; unitSet: ReadonlySet<string> }
type ServiceLinkUpdate = { proId: string; nextCatalogServiceIds: string[] }

function linkUpdateFor(
  pro: MemberOperation,
  service: ServiceLinkTarget,
  should: boolean,
  {
    activeUnitId,
    activeUserIds,
  }: { activeUnitId: string | null; activeUserIds: ReadonlySet<string> },
): ServiceLinkUpdate | null | string {
  if (activeUnitId !== null && !(pro.unitIds ?? []).includes(activeUnitId)) {
    return should ? `${pro.name || 'Profissional'} não atende nesta unidade.` : null
  }
  if (should && !activeUserIds.has(pro.userId)) {
    return `${pro.name || 'Profissional'} não faz mais parte da equipe.`
  }
  const next = nextCatalogServiceIdsFor(pro, service, should)
  if ('error' in next) return next.error
  return { proId: pro.id, nextCatalogServiceIds: next.ids }
}

async function planServiceMemberOperationLinks(
  orgId: string,
  service: ServiceLinkTarget,
  memberOperationIds: readonly string[],
  activeUnitId: string | null,
): Promise<ServiceLinkUpdate[] | string> {
  const desired = new Set(memberOperationIds)
  const [currentlyLinked, activeUserIds] = await Promise.all([
    listMemberOperationIdsForService(orgId, service.id).then((ids) => new Set(ids)),
    listActiveOrgMemberships(orgId).then((ms) => new Set(ms.map((m) => m.userId))),
  ])
  const updates: ServiceLinkUpdate[] = []
  for (const proId of new Set([...desired, ...currentlyLinked])) {
    const has = currentlyLinked.has(proId)
    const should = desired.has(proId)
    if (has === should) continue
    const pro = await getMemberOperationById(orgId, proId)
    if (!pro) continue
    const update = linkUpdateFor(pro, service, should, { activeUnitId, activeUserIds })
    if (typeof update === 'string') return update
    if (update !== null) updates.push(update)
  }
  return updates
}

async function applyServiceMemberOperationLinks(
  orgId: string,
  updates: readonly ServiceLinkUpdate[],
): Promise<CatalogItemMutationResult> {
  for (const u of updates) {
    const res = await attempt(() =>
      setMemberOperationServices(orgId, u.proId, u.nextCatalogServiceIds),
    )
    if (!res.ok) return res
  }
  return { ok: true }
}

function memberOperationIdsFromForm(formData: FormData): string[] | null {
  if (formData.get('memberOperationsField') !== 'on') return null
  return formData
    .getAll('memberOperationIds')
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
}

function linkTargetFor(id: string, parsed: CatalogItemPayload): ServiceLinkTarget {
  return { id, name: parsed.name, unitSet: new Set(parsed.unitIds ?? []) }
}
