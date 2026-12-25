'use server'

import { type Commission, liquidationStatusOf } from '@/domain'
import { hasCapability } from '@/domain/billing/capabilities'
import { sessionDb } from '@/shared/db/client'
import { commissionFromRow } from '@/shared/db/mappers/commission'
import { must, readAllPages } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { getCurrentTier } from '@/shared/org/billing-read'
import { requireCan } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'

export type MarkPaidResult = { ok: true; markedCount: number } | { ok: false; error: string }

async function assertCommissionsCapability(orgId: string): Promise<MarkPaidResult | null> {
  const tier = await getCurrentTier(orgId)
  if (!hasCapability(tier, 'commissions')) {
    return {
      ok: false,
      error: 'A liquidação de comissões está disponível no plano Pro. Faça upgrade para continuar.',
    }
  }
  return null
}

async function loadMemberCommissionsInWindow(
  orgId: string,
  attributedUserId: string,
  fromIso: string,
  toIso: string,
): Promise<Commission[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('commissions')
      .select('*')
      .eq('org_id', orgId)
      .eq('attributed_user_id', attributedUserId)
      .gte('created_at', fromIso)
      .lte('created_at', toIso)
      .order('id')
      .range(from, to),
  )
  return rows.map(commissionFromRow)
}

async function getCommissionById(orgId: string, commissionId: string): Promise<Commission | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('commissions')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', commissionId)
      .maybeSingle(),
  )
  return row ? commissionFromRow(row) : null
}

async function markPaid(
  orgId: string,
  commissionIds: string[],
  paymentProof: string | null,
): Promise<MarkPaidResult> {
  const db = await sessionDb()
  const { data, error } = await db
    .from('commissions')
    .update({
      liquidation_status: 'pago',
      paid_at: new Date().toISOString(),
      payment_proof: paymentProof,
    })
    .eq('org_id', orgId)
    .eq('liquidation_status', 'pendente')
    .in('id', commissionIds)
    .select('id')
  if (error) return { ok: false, error: messageForCategory(classifyError(error)) }
  revalidatePath('/reports')
  return { ok: true, markedCount: data.length }
}

export async function markCommissionsPaid(formData: FormData): Promise<MarkPaidResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return { ok: false, error: r.error }
  const gate = await assertCommissionsCapability(r.ctx.membership.orgId)
  if (gate) return gate

  const attributedUserId = formData.get('attributedUserId')
  if (typeof attributedUserId !== 'string' || attributedUserId.length === 0) {
    return { ok: false, error: 'Membro não informado' }
  }
  const fromIso = formData.get('fromIso')
  const toIso = formData.get('toIso')
  if (typeof fromIso !== 'string' || typeof toIso !== 'string' || !fromIso || !toIso) {
    return { ok: false, error: 'Período não informado' }
  }

  const proofRaw = formData.get('paymentProof')
  const paymentProof = typeof proofRaw === 'string' && proofRaw.trim() ? proofRaw.trim() : null

  const commissions = await loadMemberCommissionsInWindow(
    r.ctx.membership.orgId,
    attributedUserId,
    fromIso,
    toIso,
  )

  const pending = commissions.filter((c) => liquidationStatusOf(c) === 'pendente')
  if (pending.length === 0) {
    return { ok: false, error: 'Nenhuma comissão pendente no período para este membro' }
  }

  return markPaid(
    r.ctx.membership.orgId,
    pending.map((c) => c.id),
    paymentProof,
  )
}

export async function markCommissionPaid(formData: FormData): Promise<MarkPaidResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return { ok: false, error: r.error }
  const gate = await assertCommissionsCapability(r.ctx.membership.orgId)
  if (gate) return gate

  const commissionId = formData.get('commissionId')
  if (typeof commissionId !== 'string' || commissionId.length === 0) {
    return { ok: false, error: 'Comissão não informada' }
  }

  const proofRaw = formData.get('paymentProof')
  const paymentProof = typeof proofRaw === 'string' && proofRaw.trim() ? proofRaw.trim() : null

  const commission = await getCommissionById(r.ctx.membership.orgId, commissionId)
  if (!commission) return { ok: false, error: 'Comissão não encontrada' }

  if (liquidationStatusOf(commission) === 'pago') {
    return { ok: false, error: 'Comissão já paga é imutável' }
  }

  return markPaid(r.ctx.membership.orgId, [commissionId], paymentProof)
}

export type MarkPaidFormState = { ok: boolean; error?: string; markedCount?: number }

export async function markCommissionsPaidFormAction(
  _prev: MarkPaidFormState,
  formData: FormData,
): Promise<MarkPaidFormState> {
  const res = await markCommissionsPaid(formData)
  return res.ok ? { ok: true, markedCount: res.markedCount } : { ok: false, error: res.error }
}
