'use server'

import { GOAL_TARGET_MIN_CENTS, goalDocId, isValidGoalPeriod, type Goal } from '@/domain'
import { hasCapability } from '@/domain/billing/capabilities'
import { sessionDb } from '@/shared/db/client'
import { goalToRow } from '@/shared/db/mappers/goal'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { getCurrentTier } from '@/shared/org/billing-read'
import { requireCan } from '@/shared/org/membership'
import { parseBRLInput } from '@cbrl/br/money'
import { revalidatePath } from 'next/cache'

export type GoalMutationResult = { ok: true } | { ok: false; error: string }

async function assertCopilotCapability(orgId: string): Promise<GoalMutationResult | null> {
  const tier = await getCurrentTier(orgId)
  if (!hasCapability(tier, 'copilot.profit_goal')) {
    return {
      ok: false,
      error: 'O Copiloto está disponível no plano Pro. Faça upgrade para definir metas.',
    }
  }
  return null
}

type GoalFormPayload = { unitId: string; period: string; targetCents: number }

function parseGoalForm(formData: FormData): GoalFormPayload | string {
  const unitId = formString(formData, 'unitId').trim()
  if (unitId.length === 0) return 'Unidade é obrigatória'

  const period = formString(formData, 'period').trim()
  if (!isValidGoalPeriod(period)) return 'Período inválido (use AAAA-MM)'

  const raw = formString(formData, 'target').trim()
  if (raw.length === 0) return 'Informe a meta de lucro'
  const targetCents = parseBRLInput(raw)
  if (targetCents === null || targetCents < GOAL_TARGET_MIN_CENTS) {
    return 'Informe uma meta de lucro maior que zero'
  }

  return { unitId, period, targetCents }
}

export async function defineGoal(formData: FormData): Promise<GoalMutationResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return r
  const gate = await assertCopilotCapability(r.ctx.membership.orgId)
  if (gate) return gate
  const parsed = parseGoalForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const orgId = r.ctx.membership.orgId
  const id = goalDocId('profit', parsed.unitId, parsed.period)
  const now = new Date().toISOString()
  const goal: Goal = {
    id,
    orgId,
    unitId: parsed.unitId,
    period: parsed.period,
    type: 'profit',
    targetCents: parsed.targetCents,
    createdAt: now,
    updatedAt: now,
  }

  const db = await sessionDb()
  const { error } = await db.from('goals').insert(goalToRow(goal))
  if (error) return { ok: false, error: messageForCategory(classifyError(error)) }

  revalidatePath('/copilot')
  return { ok: true }
}

export async function updateGoal(goalId: string, formData: FormData): Promise<GoalMutationResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return r
  const gate = await assertCopilotCapability(r.ctx.membership.orgId)
  if (gate) return gate
  const parsed = parseGoalForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const orgId = r.ctx.membership.orgId
  const db = await sessionDb()
  const { data, error } = await db
    .from('goals')
    .update({ target_cents: parsed.targetCents, updated_at: new Date().toISOString() })
    .eq('org_id', orgId)
    .eq('id', goalId)
    .select('id')
  if (error) return { ok: false, error: messageForCategory(classifyError(error)) }
  if (data.length === 0) return { ok: false, error: 'Meta não encontrada' }

  revalidatePath('/copilot')
  return { ok: true }
}
