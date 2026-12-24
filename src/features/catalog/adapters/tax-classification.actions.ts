'use server'

import {
  parseClassificationChange,
  peersAppliedMessage,
} from '@/features/catalog/core/tax-classification'
import { sessionDb } from '@/shared/db/client'
import { toJsonValue } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'

export type ApplyClassificationState = { ok: boolean; message?: string; error?: string }

function json(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export async function applyClassificationToPeers(
  _prev: ApplyClassificationState,
  formData: FormData,
): Promise<ApplyClassificationState> {
  const access = await requireCan('canManageCatalog')
  if (!access.ok) return { ok: false, error: access.error }
  const change = parseClassificationChange(
    json(formString(formData, 'from')),
    json(formString(formData, 'to')),
  )
  if (typeof change === 'string') return { ok: false, error: change }
  try {
    const db = await sessionDb()
    const applied = must(
      await db.rpc('apply_catalog_classification', {
        p_org_id: access.ctx.membership.orgId,
        p_from: toJsonValue(change.from),
        p_to: toJsonValue(change.to),
        p_except_id: formString(formData, 'exceptId') || undefined,
      }),
    )
    revalidatePath('/catalog')
    revalidatePath('/catalog/tax-review')
    return { ok: true, message: peersAppliedMessage(applied) }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}
