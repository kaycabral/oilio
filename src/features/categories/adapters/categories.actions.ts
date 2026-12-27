'use server'

import { type Category } from '@/domain'
import { parseCategoryForm } from '@/features/categories/core/category-form'
import { assertFreeQuota } from '@/shared/billing/free-quota'
import {
  countActiveCatalogItemsInCategory,
  countCatalogItemsInCategory,
} from '@/shared/db/catalog-item-read'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { categoryToRow } from '@/shared/db/mappers/category'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getCategoryById } from '@/shared/org/category-read'
import { requireCan } from '@/shared/org/membership'
import { anyPlanIncludesCategory } from '@/shared/org/subscription-plan-read'
import { revalidatePath } from 'next/cache'

export type CategoryMutationResult = { ok: true } | { ok: false; error: string }

async function attempt(write: () => Promise<void>): Promise<CategoryMutationResult> {
  try {
    await write()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

async function patchCategory(
  orgId: string,
  categoryId: string,
  patch: TablesUpdate<'categories'>,
): Promise<CategoryMutationResult> {
  return attempt(async () => {
    const db = await sessionDb()
    const rows = must(
      await db
        .from('categories')
        .update({ ...patch })
        .eq('org_id', orgId)
        .eq('id', categoryId)
        .select('id'),
    )
    if (rows.length === 0) throw new Error('Category not found')
  })
}

export async function createCategory(formData: FormData): Promise<CategoryMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  if (activeUnitId === null)
    return {
      ok: false,
      error: 'Nenhuma unidade ativa — crie uma unidade antes de criar categorias',
    }
  const quotaError = await assertFreeQuota(orgId, 'categories', activeUnitId)
  if (quotaError) return { ok: false, error: quotaError }
  const parsed = parseCategoryForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const id = newId()
  const now = new Date().toISOString()
  const category: Category = {
    id,
    orgId,
    ...parsed,
    unitIds: [activeUnitId],
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  const created = await attempt(async () => {
    const db = await sessionDb()
    must(await db.from('categories').insert(categoryToRow(category)))
  })
  if (!created.ok) return { ok: false, error: created.error }
  revalidatePath('/categories')
  revalidatePath('/catalog')
  return { ok: true }
}

export async function updateCategory(
  categoryId: string,
  formData: FormData,
): Promise<CategoryMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const parsed = parseCategoryForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const updated = await patchCategory(orgId, categoryId, {
    name: parsed.name,
    icon: parsed.icon,
    color: parsed.color,
    active: parsed.active,
  })
  if (!updated.ok) return { ok: false, error: updated.error }
  revalidatePath('/categories')
  revalidatePath('/catalog')
  return { ok: true }
}

async function categoryReferenceCount(orgId: string, categoryId: string): Promise<number> {
  const [itemCount, planReferenced] = await Promise.all([
    countCatalogItemsInCategory(orgId, categoryId),
    anyPlanIncludesCategory(orgId, categoryId),
  ])
  return itemCount + (planReferenced ? 1 : 0)
}

export async function getCategoryDeletionImpactAction(
  categoryId: string,
): Promise<{ itemCount: number } | { error: string }> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return { error: r.error }
  const itemCount = await countActiveCatalogItemsInCategory(r.ctx.membership.orgId, categoryId)
  return { itemCount }
}

export async function deleteCategory(categoryId: string): Promise<CategoryMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId

  const refs = await categoryReferenceCount(orgId, categoryId)
  if (refs > 0) {
    return archiveCategory(categoryId)
  }

  const deleted = await attempt(async () => {
    const db = await sessionDb()
    must(await db.from('categories').delete().eq('org_id', orgId).eq('id', categoryId))
  })
  if (!deleted.ok) return deleted
  revalidatePath('/categories')
  revalidatePath('/catalog')
  return { ok: true }
}

async function restoreQuotaError(orgId: string, categoryId: string): Promise<string | null> {
  const category = await getCategoryById(orgId, categoryId)
  for (const unitId of category?.unitIds ?? []) {
    const error = await assertFreeQuota(orgId, 'categories', unitId)
    if (error) return error
  }
  return null
}

export async function archiveCategory(
  categoryId: string,
  archived = true,
): Promise<CategoryMutationResult> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return r
  if (!archived) {
    const quotaError = await restoreQuotaError(r.ctx.membership.orgId, categoryId)
    if (quotaError) return { ok: false, error: quotaError }
  }
  const archivedAt = archived ? new Date().toISOString() : null
  const res = await patchCategory(r.ctx.membership.orgId, categoryId, { archived_at: archivedAt })
  if (!res.ok) return { ok: false, error: res.error }
  revalidatePath('/categories')
  revalidatePath('/catalog')
  return { ok: true }
}
