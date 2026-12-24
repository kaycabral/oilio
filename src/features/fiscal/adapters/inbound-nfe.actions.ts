'use server'

import { invokeFiscalFunction } from '@/features/fiscal/adapters/invoke-fiscal-function'
import { inboundErrorMessage, syncSummary } from '@/features/fiscal/core/inbound-nfe'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { hasOrgFeature } from '@/shared/org/org-features'
import { revalidatePath } from 'next/cache'

export type InboundNfeActionState = { ok: boolean; message?: string; error?: string }

const PAGE = '/catalog/purchases'

export async function syncInboundNfe(
  _prev: InboundNfeActionState,
  formData: FormData,
): Promise<InboundNfeActionState> {
  const access = await requireCan('canManageOperators')
  if (!access.ok) return { ok: false, error: inboundErrorMessage('not_allowed') }
  if (!(await hasOrgFeature(access.ctx.membership.orgId, 'inbound_nfe'))) {
    return { ok: false, error: inboundErrorMessage('feature_disabled') }
  }
  const unitId = formString(formData, 'unitId')
  if (!unitId) return { ok: false, error: inboundErrorMessage(undefined) }
  const outcome = await invokeFiscalFunction('nfce', {
    action: 'dfe-sync',
    orgId: access.ctx.membership.orgId,
    unitId,
  })
  revalidatePath(PAGE)
  if (!outcome.ok) return { ok: false, error: inboundErrorMessage(outcome.error) }
  return { ok: true, message: syncSummary(outcome.documents ?? 0) }
}
