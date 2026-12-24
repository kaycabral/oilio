'use server'

import type { IcmsClassification } from '@/domain/utils/icms-st'
import { loadTaxContext, loadTaxReviewRows } from '@/features/catalog/adapters/tax-review'
import {
  classifyItem,
  decisionChanges,
  icmsChanges,
  reviewGroups,
  taxApplySummary,
} from '@/features/catalog/core/tax-review'
import { sessionDb } from '@/shared/db/client'
import { toJsonOrNull } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { withActionContext } from '@cbrl/log'
import { revalidatePath } from 'next/cache'

export type IcmsSuggestion =
  | { status: 'unavailable'; reason: string | null }
  | { status: 'ready'; classification: IcmsClassification }

export type TaxReviewActionState = { ok: boolean; message?: string; error?: string }

export const suggestProductIcms = withActionContext(
  async (input: { ncm: string; cest: string; name: string }): Promise<IcmsSuggestion> => {
    const access = await requireCan('canManageCatalog')
    if (!access.ok) return { status: 'unavailable', reason: null }
    const context = await loadTaxContext(access.ctx.membership)
    if (context.status === 'no-unit') return { status: 'unavailable', reason: null }
    if (context.status === 'unsupported') return { status: 'unavailable', reason: context.reason }
    const classification = classifyItem(
      {
        ncm: input.ncm.replace(/\D/g, '') || null,
        cest: input.cest.replace(/\D/g, '') || null,
        name: input.name,
      },
      context.uf,
      context.rules,
      context.on,
    )
    return { status: 'ready', classification }
  },
)

export async function applyTaxReview(
  _prev: TaxReviewActionState,
  _formData: FormData,
): Promise<TaxReviewActionState> {
  const access = await requireCan('canManageCatalog')
  if (!access.ok) return { ok: false, error: access.error }
  const orgId = access.ctx.membership.orgId
  const context = await loadTaxContext(access.ctx.membership)
  if (context.status === 'no-unit') return { ok: false, error: 'Escolha uma unidade.' }
  if (context.status === 'unsupported') return { ok: false, error: context.reason }
  try {
    const changes = icmsChanges(await loadTaxReviewRows(orgId, context))
    const db = await sessionDb()
    const applied = must(
      await db.rpc('apply_catalog_icms', {
        p_org_id: orgId,
        p_changes: toJsonOrNull(changes) ?? [],
      }),
    )
    revalidatePath('/catalog')
    revalidatePath('/catalog/tax-review')
    return { ok: true, message: taxApplySummary(applied, changes.length) }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

export async function decideTaxReview(
  _prev: TaxReviewActionState,
  formData: FormData,
): Promise<TaxReviewActionState> {
  const access = await requireCan('canManageCatalog')
  if (!access.ok) return { ok: false, error: access.error }
  const orgId = access.ctx.membership.orgId
  const context = await loadTaxContext(access.ctx.membership)
  if (context.status === 'no-unit') return { ok: false, error: 'Escolha uma unidade.' }
  if (context.status === 'unsupported') return { ok: false, error: context.reason }
  try {
    const key = formString(formData, 'group')
    const group = reviewGroups(await loadTaxReviewRows(orgId, context)).find(
      (candidate) => candidate.key === key,
    )
    if (!group) return { ok: false, error: 'Esses produtos já foram revisados.' }
    const changes = decisionChanges(group, formString(formData, 'choice'))
    if (typeof changes === 'string') return { ok: false, error: changes }
    const db = await sessionDb()
    const applied = must(
      await db.rpc('apply_catalog_icms', {
        p_org_id: orgId,
        p_changes: toJsonOrNull(changes) ?? [],
      }),
    )
    revalidatePath('/catalog')
    revalidatePath('/catalog/tax-review')
    return { ok: true, message: taxApplySummary(applied, changes.length) }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}
