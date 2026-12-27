'use server'

import { type SubscriptionPlan } from '@/domain'
import {
  deletePlanRow,
  insertPlan,
  savePlan,
  setPlanArchivedAt,
} from '@/features/plans/adapters/plan-write'
import { findDanglingCoverageRef, parsePlanForm } from '@/features/plans/core/plan-form'
import { assertFreeQuota } from '@/shared/billing/free-quota'
import { listCatalogItemIds } from '@/shared/db/catalog-item-read'
import { newId } from '@/shared/db/new-id'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { listCategoriesForUnit } from '@/shared/org/category-read'
import { canDeletePlan } from '@/shared/org/delete-guard'
import { requireRecurringCan } from '@/shared/org/membership'
import { getSubscriptionPlanById } from '@/shared/org/subscription-plan-read'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

export type PlanMutationResult = { ok: true } | { ok: false; error: string }

async function attempt(write: () => Promise<void>): Promise<PlanMutationResult> {
  try {
    await write()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

async function validateCoverageRefs(
  orgId: string,
  unitId: string,
  includedItemIds: string[],
  includedCategoryIds: string[],
): Promise<string | null> {
  if (includedItemIds.length === 0 && includedCategoryIds.length === 0) return null
  const [itemIds, categories] = await Promise.all([
    listCatalogItemIds(orgId, unitId),
    listCategoriesForUnit(orgId, unitId),
  ])
  const existingItemIds = new Set(itemIds)
  const existingCategoryIds = new Set(categories.map((c) => c.id))
  return findDanglingCoverageRef(
    includedItemIds,
    includedCategoryIds,
    existingItemIds,
    existingCategoryIds,
  )
}

export async function createPlan(formData: FormData): Promise<PlanMutationResult> {
  const r = await requireRecurringCan('canManagePlans')
  if (!r.ok) return r
  const quotaError = await assertFreeQuota(r.ctx.membership.orgId, 'plans')
  if (quotaError) return { ok: false, error: quotaError }
  const parsed = parsePlanForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  if (activeUnitId === null) return { ok: false, error: 'Nenhuma unidade ativa.' }

  const coverageError = await validateCoverageRefs(
    r.ctx.membership.orgId,
    activeUnitId,
    parsed.includedItemIds,
    parsed.includedCategoryIds,
  )
  if (coverageError) return { ok: false, error: coverageError }

  const id = newId()
  const now = new Date().toISOString()
  const { allowedTimeScope, bookingLimits, ...rest } = parsed
  const plan: SubscriptionPlan = {
    id,
    orgId: r.ctx.membership.orgId,
    unitId: activeUnitId,
    ...rest,
    ...(allowedTimeScope ? { allowedTimeScope } : {}),
    ...(bookingLimits ? { bookingLimits } : {}),
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  const created = await attempt(() => insertPlan(plan))
  if (!created.ok) return { ok: false, error: created.error }
  revalidatePath('/plans')
  if (formData.get('stay') === '1') return { ok: true }
  redirect('/plans')
}

export async function updatePlan(planId: string, formData: FormData): Promise<PlanMutationResult> {
  const r = await requireRecurringCan('canManagePlans')
  if (!r.ok) return r
  const parsed = parsePlanForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const [existing, { activeUnitId }] = await Promise.all([
    getSubscriptionPlanById(r.ctx.membership.orgId, planId),
    resolveActiveUnit(r.ctx.membership),
  ])
  if (!existing || existing.unitId !== activeUnitId) {
    return { ok: false, error: 'Plano não encontrado nesta unidade' }
  }

  const coverageError = await validateCoverageRefs(
    r.ctx.membership.orgId,
    existing.unitId,
    parsed.includedItemIds,
    parsed.includedCategoryIds,
  )
  if (coverageError) return { ok: false, error: coverageError }
  const { allowedTimeScope, bookingLimits, ...rest } = parsed
  const { allowedTimeScope: _allowedTimeScope, bookingLimits: _bookingLimits, ...base } = existing
  const next: SubscriptionPlan = {
    ...base,
    ...rest,
    ...(allowedTimeScope ? { allowedTimeScope } : {}),
    ...(bookingLimits ? { bookingLimits } : {}),
    updatedAt: new Date().toISOString(),
  }
  const updated = await attempt(() => savePlan(next))
  if (!updated.ok) return { ok: false, error: updated.error }
  revalidatePath('/plans')
  redirect('/plans')
}

export async function deletePlan(planId: string): Promise<PlanMutationResult> {
  const r = await requireRecurringCan('canManagePlans')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId

  if (!(await canDeletePlan(orgId, planId))) {
    return archivePlan(planId)
  }

  const deleted = await attempt(() => deletePlanRow(orgId, planId))
  if (!deleted.ok) return deleted
  revalidatePath('/plans')
  return { ok: true }
}

export async function archivePlan(planId: string, archived = true): Promise<PlanMutationResult> {
  const r = await requireRecurringCan('canManagePlans')
  if (!r.ok) return r
  if (!archived) {
    const quotaError = await assertFreeQuota(r.ctx.membership.orgId, 'plans')
    if (quotaError) return { ok: false, error: quotaError }
  }
  const archivedAt = archived ? new Date().toISOString() : null
  const res = await attempt(() => setPlanArchivedAt(r.ctx.membership.orgId, planId, archivedAt))
  if (!res.ok) return { ok: false, error: res.error }
  revalidatePath('/plans')
  return { ok: true }
}
