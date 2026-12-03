'use server'

import {
  DEFAULT_UNIT_TIMEZONE,
  FIXED_COST_NAME_MAX,
  FIXED_COST_NAME_MIN,
  isFixedCostCategory,
  type FixedCost,
  type FixedCostOverride,
} from '@/domain'
import { firstInstantOfMonthUtc, toOrgMonth } from '@/domain/utils/competence-month'
import {
  getFixedCostById,
  getFixedCostOverride,
} from '@/features/finance/adapters/fixed-costs.repo'
import {
  parseEffectiveFromMonth,
  parseFixedCostForm,
} from '@/features/finance/core/fixed-cost-form'
import { sessionDb } from '@/shared/db/client'
import { fixedCostToRow } from '@/shared/db/mappers/fixed-cost'
import { fixedCostOverrideToRow } from '@/shared/db/mappers/fixed-cost-override'
import { newId } from '@/shared/db/new-id'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { getUnitTimezone } from '@/shared/org/unit-read'
import { parseSignedBRLInput } from '@cbrl/br/money'
import { revalidatePath } from 'next/cache'

export type FixedCostMutationResult = { ok: true } | { ok: false; error: string }

const UNIT_FIELD = 'unitId'

const NOT_FOUND = 'Custo fixo não encontrado'

function failure(error: { message: string }): FixedCostMutationResult {
  if (error.message === 'fixed_cost_not_found') return { ok: false, error: NOT_FOUND }
  if (error.message === 'fixed_cost_not_current') {
    return { ok: false, error: 'Só a vigência corrente pode ser alterada' }
  }
  return { ok: false, error: messageForCategory(classifyError(error)) }
}

function done(): FixedCostMutationResult {
  revalidatePath('/finance')
  return { ok: true }
}

export async function createFixedCost(formData: FormData): Promise<FixedCostMutationResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const unitId = formString(formData, UNIT_FIELD).trim()
  if (unitId === '') return { ok: false, error: 'Unidade é obrigatória' }

  const parsed = parseFixedCostForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const tz = (await getUnitTimezone(orgId, unitId)) ?? DEFAULT_UNIT_TIMEZONE
  const id = newId()
  const now = new Date().toISOString()
  const cost: FixedCost = {
    id,
    orgId,
    unitId,
    seriesId: id,
    name: parsed.name,
    category: parsed.category,
    amountCents: parsed.amountCents,
    effectiveFrom: firstInstantOfMonthUtc(parsed.effectiveFromMonth, tz),
    effectiveTo: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  const db = await sessionDb()
  const { error } = await db.from('fixed_costs').insert(fixedCostToRow(cost))
  return error ? failure(error) : done()
}

export async function updateFixedCostValue(
  fixedCostId: string,
  formData: FormData,
): Promise<FixedCostMutationResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId

  const current = await getFixedCostById(orgId, fixedCostId)
  if (!current) return { ok: false, error: NOT_FOUND }
  if (current.effectiveTo !== null) {
    return { ok: false, error: 'Só a vigência corrente pode ser alterada' }
  }

  const amountCents = parseSignedBRLInput(formString(formData, 'amount'))
  if (amountCents === null || amountCents < 1) return { ok: false, error: 'Valor inválido' }

  const changeMonth = parseEffectiveFromMonth(formString(formData, 'effectiveFrom'))
  if (changeMonth === null) return { ok: false, error: 'Vigência inválida' }
  const tz = (await getUnitTimezone(orgId, current.unitId)) ?? DEFAULT_UNIT_TIMEZONE
  const changeAt = firstInstantOfMonthUtc(changeMonth, tz)
  if (changeMonth <= toOrgMonth(current.effectiveFrom, tz)) {
    return { ok: false, error: 'A nova vigência deve começar depois da atual' }
  }

  const db = await sessionDb()
  const { error } = await db.rpc('supersede_fixed_cost', {
    p_org_id: orgId,
    p_fixed_cost_id: current.id,
    p_next_id: newId(),
    p_amount_cents: amountCents,
    p_effective_from: changeAt,
  })
  return error ? failure(error) : done()
}

export async function updateFixedCostMeta(
  fixedCostId: string,
  formData: FormData,
): Promise<FixedCostMutationResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId

  const current = await getFixedCostById(orgId, fixedCostId)
  if (!current) return { ok: false, error: NOT_FOUND }

  const changes: { name?: string; category?: FixedCost['category'] } = {}
  const name = formString(formData, 'name').trim()
  if (name !== '') {
    if (name.length < FIXED_COST_NAME_MIN) return { ok: false, error: 'Nome é obrigatório' }
    if (name.length > FIXED_COST_NAME_MAX) {
      return { ok: false, error: `Nome muito longo (máx. ${FIXED_COST_NAME_MAX})` }
    }
    changes.name = name
  }
  const category = formString(formData, 'category').trim()
  if (category !== '') {
    if (!isFixedCostCategory(category)) return { ok: false, error: 'Categoria inválida' }
    changes.category = category
  }
  if (Object.keys(changes).length === 0) return { ok: true }

  const db = await sessionDb()
  const { error } = await db
    .from('fixed_costs')
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq('org_id', orgId)
    .eq('id', fixedCostId)
  return error ? failure(error) : done()
}

export async function archiveFixedCost(
  fixedCostId: string,
  archived = true,
): Promise<FixedCostMutationResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const current = await getFixedCostById(orgId, fixedCostId)
  if (!current) return { ok: false, error: NOT_FOUND }

  const archivedAt = archived ? new Date().toISOString() : null
  const db = await sessionDb()
  const { error } = await db
    .from('fixed_costs')
    .update({ archived_at: archivedAt, updated_at: new Date().toISOString() })
    .eq('org_id', orgId)
    .eq('id', fixedCostId)
  return error ? failure(error) : done()
}

export async function setFixedCostOverride(
  fixedCostId: string,
  month: string,
  formData: FormData,
): Promise<FixedCostMutationResult> {
  const r = await requireCan('canViewFinancials')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, error: 'Mês inválido' }

  const current = await getFixedCostById(orgId, fixedCostId)
  if (!current) return { ok: false, error: NOT_FOUND }

  const amountCents = parseSignedBRLInput(formString(formData, 'amount'))
  if (amountCents === null || amountCents < 1) return { ok: false, error: 'Valor inválido' }

  const existing = await getFixedCostOverride(orgId, current.seriesId, month)
  const now = new Date().toISOString()
  if (existing) {
    const db = await sessionDb()
    const { error } = await db
      .from('fixed_cost_overrides')
      .update({ amount_cents: amountCents, updated_at: now })
      .eq('org_id', orgId)
      .eq('id', existing.id)
    return error ? failure(error) : done()
  }

  const id = newId()
  const override: FixedCostOverride = {
    id,
    orgId,
    unitId: current.unitId,
    seriesId: current.seriesId,
    month,
    amountCents: amountCents,
    createdAt: now,
    updatedAt: now,
  }
  const db = await sessionDb()
  const { error } = await db.from('fixed_cost_overrides').insert(fixedCostOverrideToRow(override))
  return error ? failure(error) : done()
}
