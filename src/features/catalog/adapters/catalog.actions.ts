'use server'

import {
  type CatalogItem,
  type CatalogItemKind,
  type MemberOperation,
  type ServicePriceVisibility,
  isCatalogService,
  normalizeCatalogItemKind,
  normalizeServicePriceVisibility,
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
import { getCatalogItemById } from '@/shared/db/catalog-item-read'
import { isForeignKeyViolation } from '@/shared/db/errors'
import { newId } from '@/shared/db/new-id'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formCents, formString } from '@/shared/form-data'
import { getCategoryById } from '@/shared/org/category-read'
import { canDeleteCatalogItem } from '@/shared/org/delete-guard'
import {
  getMemberOperationById,
  listMemberOperationIdsForService,
} from '@/shared/org/member-operation-read'
import {
  listActiveOrgMemberships,
  requireManagerCtx,
  requireOwnerCtx,
} from '@/shared/org/membership'
import { listUnitIds } from '@/shared/org/unit-read'
import { runProductGate } from '@/shared/product'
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
type CatalogItemPayload = CatalogItem extends infer T
  ? T extends CatalogItem
    ? Omit<T, StoredFields>
    : never
  : never

async function orgUnitIds(orgId: string): Promise<Set<string>> {
  return new Set(await listUnitIds(orgId))
}

async function orgCategoryExists(orgId: string, categoryId: string): Promise<boolean> {
  return (await getCategoryById(orgId, categoryId)) !== null
}

async function parseCatalogItemForm(
  orgId: string,
  formData: FormData,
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

  const unitIds = formData
    .getAll('unitIds')
    .filter((v): v is string => typeof v === 'string')
    .filter((s) => s.length > 0)
  if (unitIds.length === 0) {
    return 'Selecione pelo menos uma unidade onde o item é oferecido.'
  }
  const known = await orgUnitIds(orgId)
  const unknown = unitIds.filter((u) => !known.has(u))
  if (unknown.length > 0) {
    return `Unidade(s) desconhecida(s): ${unknown.join(', ')}`
  }
  const uniqueUnitIds = Array.from(new Set(unitIds))

  const overrides = parseUnitOverrides(formData, uniqueUnitIds)
  if (typeof overrides === 'string') return overrides

  const common = {
    name,
    categoryId,
    priceCents,
    commission,
    unitIds: uniqueUnitIds,
    unitOverrides: overrides,
    publicVisible,
    priceVisibility,
    active,
  }

  if (kind === 'service') {
    const duration = Number(formData.get('durationMinutes'))
    if (!Number.isFinite(duration) || duration <= 0 || duration > 24 * 60) {
      return 'Duração inválida (em minutos, > 0)'
    }
    const requiredResources = formString(formData, 'requiredResources')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
    return {
      kind: 'service',
      ...common,
      durationMinutes: Math.round(duration),
      requiredResources,
    }
  }

  const sku = formString(formData, 'sku').trim() || null
  const stock = Number(formData.get('stock'))
  if (!Number.isFinite(stock) || stock < 0) return 'Estoque inválido'
  return {
    kind: 'product',
    ...common,
    sku,
    stock: Math.round(stock),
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
  const r = await requireManagerCtx()
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const parsed = await parseCatalogItemForm(orgId, formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const productFields =
    parsed.kind === 'product'
      ? await runProductGate(formString(formData, 'gtin'), { name: parsed.name })
      : {}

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

export async function updateCatalogItem(
  catalogItemId: string,
  formData: FormData,
): Promise<CatalogItemMutationResult> {
  const r = await requireManagerCtx()
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const parsed = await parseCatalogItemForm(orgId, formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const changes = parsed.kind === 'product' ? omitGtinFields(parsed) : parsed

  const existing = await getCatalogItemById(orgId, catalogItemId)
  if (!existing) return { ok: false, error: 'Item não encontrado' }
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
  const r = await requireOwnerCtx()
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId

  if (!(await canDeleteCatalogItem(orgId, catalogItemId))) {
    return archiveCatalogItem(catalogItemId)
  }

  try {
    await deleteCatalogItemRow(orgId, catalogItemId)
  } catch (err) {
    if (isForeignKeyViolation(err)) {
      return {
        ok: false,
        error: 'Não é possível excluir este item: há agendamentos vinculados a ele.',
      }
    }
    return { ok: false as const, error: messageForCategory(classifyError(err)) }
  }
  revalidatePath('/catalog')
  return { ok: true }
}

export async function archiveCatalogItem(
  catalogItemId: string,
  archived = true,
): Promise<CatalogItemMutationResult> {
  const r = await requireOwnerCtx()
  if (!r.ok) return r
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
    if (should && !activeUserIds.has(pro.userId)) {
      return `${pro.name || 'Profissional'} não faz mais parte da equipe.`
    }
    const next = nextCatalogServiceIdsFor(pro, service, should)
    if ('error' in next) return next.error
    updates.push({ proId: pro.id, nextCatalogServiceIds: next.ids })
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
