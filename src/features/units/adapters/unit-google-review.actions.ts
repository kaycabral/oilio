'use server'

import { canAccessUnit, parseGoogleReviewUrl } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { requireCan } from '@/shared/org/membership'
import { getUnitGoogleReviewUrl } from '@/shared/org/unit-read'
import { withActionContext } from '@cbrl/log'
import { revalidatePath } from 'next/cache'

export type UnitGoogleReviewResult = { ok: true } | { ok: false; error: string }

export async function loadUnitGoogleReview(unitId: string): Promise<{ url: string | null } | null> {
  const r = await requireCan('canManageOperators')
  if (!r.ok || !canAccessUnit(r.ctx.membership, unitId)) return null
  return { url: await getUnitGoogleReviewUrl(r.ctx.membership.orgId, unitId) }
}

/** @remarks Saves (or clears, when empty) the unit's "review us on Google" link; the database CHECK is the final guard. */
export const saveUnitGoogleReview = withActionContext(
  async (unitId: string, formData: FormData): Promise<UnitGoogleReviewResult> => {
    const r = await requireCan('canManageOperators')
    if (!r.ok) return r
    if (!canAccessUnit(r.ctx.membership, unitId))
      return { ok: false, error: 'Unidade não encontrada' }
    const raw = formData.get('googleReviewUrl')
    const parsed = parseGoogleReviewUrl(typeof raw === 'string' ? raw : '')
    if (!parsed.ok) return parsed
    try {
      const db = await sessionDb()
      const updated = must(
        await db
          .from('units')
          .update({ google_review_url: parsed.url })
          .eq('org_id', r.ctx.membership.orgId)
          .eq('id', unitId)
          .select('id'),
      )
      if (updated.length === 0) return { ok: false, error: 'Unidade não encontrada' }
    } catch (err) {
      return { ok: false, error: messageForCategory(classifyError(err)) }
    }
    revalidatePath('/', 'layout')
    return { ok: true }
  },
)
