'use server'

import { parseFormalizationFromForm } from '@/features/company/core/formalize'
import { sessionDb } from '@/shared/db/client'
import { toJsonValue } from '@/shared/db/mappers/json'
import { unitTaxIdentityToRow } from '@/shared/db/mappers/unit'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { getUnitById } from '@/shared/org/unit-read'
import { revalidatePath } from 'next/cache'

export type FormalizeResult = { ok: true } | { ok: false; error: string }

export async function formalizeUnit(formData: FormData): Promise<FormalizeResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId

  const unitId = formString(formData, 'unitId').trim()
  if (unitId.length === 0) return { ok: false, error: 'Unidade não informada' }

  const parsed = parseFormalizationFromForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const unit = await getUnitById(orgId, unitId)
  if (!unit) return { ok: false, error: 'Unidade não encontrada' }
  if (unit.fiscal.kind === 'company') {
    return { ok: false, error: 'Esta unidade já está formalizada.' }
  }

  const formalizedAt = new Date().toISOString()

  try {
    const db = await sessionDb()
    must(
      await db
        .from('units')
        .update({
          fiscal_kind: 'company',
          fiscal: toJsonValue({
            kind: 'company',
            taxId: parsed.taxId,
            companyProfile: parsed.companyProfile,
            formalizedAt,
          }),
          ...unitTaxIdentityToRow({
            kind: 'company',
            taxId: parsed.taxId,
            legalName: parsed.legalName,
            tradeName: parsed.tradeName,
          }),
          ...(parsed.address ? { address: toJsonValue(parsed.address) } : {}),
          updated_at: formalizedAt,
        })
        .eq('org_id', orgId)
        .eq('id', unitId),
    )
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }

  revalidatePath('/company')
  revalidatePath(`/units/${unitId}`)
  return { ok: true }
}
