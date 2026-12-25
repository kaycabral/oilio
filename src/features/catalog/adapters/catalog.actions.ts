'use server'

import {
  MeasureUnit,
  allowsFraction,
  isCatalogProduct,
  isCatalogService,
  measureUnitOf,
  normalizeCatalogItemKind,
  parseQuantityInput,
  roundQuantity,
  withStockAt,
  type CatalogItem,
  type CatalogItemKind,
  type CatalogProductItem,
  type CatalogServiceItem,
  type MemberOperation,
  type ProductFiscal,
} from '@/domain'
import {
  deleteCatalogItemRow,
  insertCatalogItem,
  patchCatalogItem,
  safeCatalogItem,
  saveCatalogItem,
  setMemberOperationServices,
  toCatalogItem,
} from '@/features/catalog/adapters/catalog-item-write'
import {
  gtinsInBase,
  knownNcmForGtin,
  orgInvoicesGoods,
  productFiscalModeFor,
} from '@/features/catalog/adapters/product-invoicing'
import { countClassificationPeers } from '@/features/catalog/adapters/tax-classification'
import {
  parseCommissionFromForm,
  priceVisibilityFromForm,
} from '@/features/catalog/core/catalog-item-form'
import {
  fiscalFieldsForMode,
  ncmRequiredError,
  parseProductFiscalForm,
  parseServiceFiscalForm,
  type ProductFiscalFields,
} from '@/features/catalog/core/product-fiscal'
import {
  classificationChange,
  classificationOf,
  type ClassificationPeers,
} from '@/features/catalog/core/tax-classification'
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
import { catalogGtinFor } from '@/shared/product/product-enrichment'
import { revalidatePath } from 'next/cache'

export type CatalogItemMutationResult = { ok: true } | { ok: false; error: string }

export type CatalogItemUpdateResult =
  { ok: true; peers?: ClassificationPeers } | { ok: false; error: string }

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
  unitId: string
  baseStock: Record<string, number>
  gtin14: string | null
  fiscal: ProductFiscalFields
}

const NO_FISCAL: ProductFiscalFields = { ncm: null, cest: null, fiscal: null }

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
  const priceVisibility = priceVisibilityFromForm(kind, formData)

  const common = {
    name,
    categoryId,
    priceCents,
    commission,
    unitId: scope.unitId,
    publicVisible,
    priceVisibility,
    active,
  }

  if (kind === 'service') {
    const fields = parseServiceFields(formData)
    return typeof fields === 'string' ? fields : { kind: 'service', ...common, ...fields }
  }

  const sku = formString(formData, 'sku').trim() || null
  const fiscalFields = await productFiscalFieldsFrom(orgId, formData, scope, active)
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
    unitStock: withStockAt(scope.baseStock, scope.unitId, roundQuantity(stock)),
    measureUnit,
    gtin14: null,
  }
}

async function productFiscalFieldsFrom(
  orgId: string,
  formData: FormData,
  scope: UnitScope,
  active: boolean,
): Promise<ProductFiscalFields | string> {
  const typed = parseProductFiscalForm(formData)
  if (typeof typed === 'string') return typed
  const mode = await productFiscalModeFor(orgId, scope.gtin14)
  const fields = fiscalFieldsForMode(mode, typed, scope.fiscal)
  if (mode === 'hidden') return fields
  return (await missingNcmError(orgId, fields.ncm, scope.gtin14, active)) ?? fields
}

async function missingNcmError(
  orgId: string,
  ncm: string | null,
  gtin14: string | null,
  active: boolean,
): Promise<string | null> {
  if (ncm !== null || !active) return null
  const [invoicesGoods, knownNcm] = await Promise.all([
    orgInvoicesGoods(orgId),
    knownNcmForGtin(gtin14),
  ])
  return ncmRequiredError(ncm, invoicesGoods, knownNcm, active)
}

function omitGtinFields(
  parsed: CatalogItemPayload & { kind: 'product' },
): Omit<CatalogItemPayload & { kind: 'product' }, 'gtin14'> {
  const { gtin14: _gtin14, ...rest } = parsed
  return rest
}

async function changesFor(
  parsed: CatalogItemPayload,
  existing: CatalogItem,
): Promise<Partial<CatalogItemPayload>> {
  if (parsed.kind !== 'product' || !isCatalogProduct(existing)) return parsed
  return { ...omitGtinFields(parsed), ...(await baseLockedUnit(existing)) }
}

async function baseLockedUnit(
  existing: CatalogProductItem,
): Promise<{ measureUnit: MeasureUnit } | Record<never, never>> {
  const locked = existing.gtin14 !== null && (await gtinsInBase([existing.gtin14])).length > 0
  return locked ? { measureUnit: measureUnitOf(existing) } : {}
}

export async function createCatalogItem(formData: FormData): Promise<CatalogItemMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const quotaError = await assertFreeQuota(orgId, 'catalogItems')
  if (quotaError) return { ok: false, error: quotaError }
  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  if (activeUnitId === null) {
    return { ok: false, error: 'Cadastre ao menos uma unidade em Unidades antes de criar itens.' }
  }
  const gtin14 =
    normalizeCatalogItemKind(formData.get('kind')) === 'product'
      ? await catalogGtinFor(orgId, formString(formData, 'gtin'))
      : null
  const parsed = await parseCatalogItemForm(orgId, formData, {
    unitId: activeUnitId,
    baseStock: {},
    gtin14,
    fiscal: NO_FISCAL,
  })
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const productFields = parsed.kind === 'product' ? { gtin14 } : {}

  const id = newId()
  const memberOperationIds = parsed.kind === 'service' ? memberOperationIdsFromForm(formData) : null
  const links =
    memberOperationIds === null
      ? []
      : await planServiceMemberOperationLinks(orgId, linkTargetFor(id, parsed), memberOperationIds)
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

async function peersFor(
  orgId: string,
  existing: CatalogItem,
  saved: CatalogItem,
): Promise<ClassificationPeers | undefined> {
  if (!isCatalogProduct(existing) || !isCatalogProduct(saved)) return undefined
  const change = classificationChange(classificationOf(existing), classificationOf(saved))
  if (!change) return undefined
  try {
    const count = await countClassificationPeers(orgId, change.from, saved.id)
    return count > 0 ? { ...change, count, exceptId: saved.id } : undefined
  } catch {
    return undefined
  }
}

export async function updateCatalogItem(
  catalogItemId: string,
  formData: FormData,
): Promise<CatalogItemUpdateResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const [existing, { activeUnitId }] = await Promise.all([
    getCatalogItemById(orgId, catalogItemId),
    resolveActiveUnit(r.ctx.membership),
  ])
  if (!existing || existing.unitId !== activeUnitId) {
    return { ok: false, error: 'Item não encontrado nesta unidade' }
  }
  const parsed = await parseCatalogItemForm(orgId, formData, {
    unitId: existing.unitId,
    baseStock: isCatalogProduct(existing) ? existing.unitStock : {},
    gtin14: isCatalogProduct(existing) ? existing.gtin14 : null,
    fiscal: isCatalogProduct(existing)
      ? { ncm: existing.ncm ?? null, cest: existing.cest ?? null, fiscal: existing.fiscal ?? null }
      : NO_FISCAL,
  })
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const changes = await changesFor(parsed, existing)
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
        )
  if (typeof links === 'string') return { ok: false, error: links }
  const merged = safeCatalogItem({ ...existing, ...changes, updatedAt: new Date().toISOString() })
  if (typeof merged === 'string') return { ok: false, error: merged }
  const updated = await attempt(() => saveCatalogItem(merged))
  if (!updated.ok) return { ok: false, error: updated.error }
  const linked = await applyServiceMemberOperationLinks(orgId, links)
  revalidatePath('/catalog')
  if (!linked.ok) return linked
  const peers = await peersFor(orgId, existing, merged)
  return peers ? { ok: true, peers } : { ok: true }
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
): string[] {
  if (should) return Array.from(new Set([...(pro.catalogServiceIds ?? []), service.id]))
  return (pro.catalogServiceIds ?? []).filter((s) => s !== service.id)
}

type ServiceLinkTarget = { id: string; name: string; unitId: string }
type ServiceLinkUpdate = { proId: string; nextCatalogServiceIds: string[] }

function linkUpdateFor(
  pro: MemberOperation,
  service: ServiceLinkTarget,
  should: boolean,
  activeUserIds: ReadonlySet<string>,
): ServiceLinkUpdate | null | string {
  if (!(pro.unitIds ?? []).includes(service.unitId)) {
    return should ? `${pro.name || 'Profissional'} não atende nesta unidade.` : null
  }
  if (should && !activeUserIds.has(pro.userId)) {
    return `${pro.name || 'Profissional'} não faz mais parte da equipe.`
  }
  return { proId: pro.id, nextCatalogServiceIds: nextCatalogServiceIdsFor(pro, service, should) }
}

async function planServiceMemberOperationLinks(
  orgId: string,
  service: ServiceLinkTarget,
  memberOperationIds: readonly string[],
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
    const update = linkUpdateFor(pro, service, should, activeUserIds)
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
  return { id, name: parsed.name, unitId: parsed.unitId }
}
