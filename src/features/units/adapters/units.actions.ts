'use server'

import {
  canAccessUnit,
  DEFAULT_UNIT_FISCAL,
  inferTimezoneFromAddress,
  isCatalogService,
  isValidUnitSlug,
  slugifyUnitName,
  type StoredUnit,
  type Unit,
} from '@/domain'
import { settingsUrl } from '@/features/settings/core/settings-sections'
import { assertActiveUnitQuota } from '@/features/units/adapters/units-quota'
import {
  computeUnitPublishReadiness,
  unitHasAddressAndHours,
  type UnitPublishReadiness,
} from '@/features/units/core/publish-readiness'
import {
  assembleAgenda,
  parseAppointmentConfig,
  parseUnitForm,
} from '@/features/units/core/unit-form'
import { syncStripeSubscriptionQuantity } from '@/shared/billing/stripe-sync'
import { getUnitAdditionCost, type UnitAdditionCost } from '@/shared/billing/unit-cost-preview'
import { listCatalogItems } from '@/shared/db/catalog-item-read'
import { sessionDb } from '@/shared/db/client'
import { isForeignKeyViolation } from '@/shared/db/errors'
import { unitPiiToRow, unitToRow } from '@/shared/db/mappers/unit'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'
import { rememberLastUnit } from '@/shared/db/users'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { track } from '@/shared/lib/track'
import { setActiveUnitCookie } from '@/shared/org/active-unit'
import { canDeleteUnit } from '@/shared/org/delete-guard'
import { hasOperationalMemberOperationInUnit } from '@/shared/org/member-operation-read'
import { requireCan } from '@/shared/org/membership'
import { getUnitById, listUnitSlugs } from '@/shared/org/unit-read'
import { toRoute } from '@/shared/routes'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

export type UnitMutationResult = { ok: true } | { ok: false; error: string }

const SLUG_MAX_ATTEMPTS = 50

async function attempt(write: () => Promise<void>): Promise<UnitMutationResult> {
  try {
    await write()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

function storedOf(unit: Unit): StoredUnit {
  const { mobile: _mobile, email: _email, ...stored } = unit
  return stored
}

async function saveUnit(unit: StoredUnit, pii: { mobile: string; email: string | null } | null) {
  const db = await sessionDb()
  must(
    await db
      .from('units')
      .update({ ...unitToRow(unit), ...(pii ? unitPiiToRow(pii) : {}) })
      .eq('org_id', unit.orgId)
      .eq('id', unit.id),
  )
}

async function resolveUnitSlug({
  orgId,
  desired,
  name,
  selfUnitId,
}: {
  orgId: string
  desired: string
  name: string
  selfUnitId: string | null
}): Promise<string | null> {
  const existing = await listUnitSlugs(orgId)
  function isTaken(candidate: string): boolean {
    return existing.some((u) => u.slug === candidate && u.id !== selfUnitId)
  }
  if (desired.length > 0) {
    return isTaken(desired) ? null : desired
  }
  const base = slugifyUnitName(name) || 'unidade'
  const safeBase = isValidUnitSlug(base) ? base : `${base}-1`
  for (let i = 0; i < SLUG_MAX_ATTEMPTS; i++) {
    const candidate = i === 0 ? safeBase : `${safeBase}-${i + 1}`
    if (!isValidUnitSlug(candidate)) continue
    if (!isTaken(candidate)) return candidate
  }
  return null
}

export async function createUnit(formData: FormData): Promise<UnitMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId
  const quotaError = await assertActiveUnitQuota(orgId)
  if (quotaError) return { ok: false, error: quotaError }

  const parsed = parseUnitForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const unitId = newId()
  const slug = await resolveUnitSlug({
    orgId: r.ctx.membership.orgId,
    desired: parsed.slug,
    name: parsed.name,
    selfUnitId: null,
  })
  if (!slug) {
    return {
      ok: false,
      error: parsed.slug
        ? `Slug "${parsed.slug}" já está em uso nesta empresa. Escolha outro.`
        : 'Não foi possível gerar um slug único a partir do nome. Edite o slug manualmente.',
    }
  }
  const now = new Date().toISOString()
  const stored: StoredUnit = {
    id: unitId,
    orgId: r.ctx.membership.orgId,
    name: parsed.name,
    slug,
    address: parsed.address,
    timezone: inferTimezoneFromAddress(parsed.address.state, parsed.address.city),
    agenda: assembleAgenda(
      parsed.hoursMode,
      parsed.businessHours,
      null,
      parsed.hoursMode === 'appointment' ? parseAppointmentConfig(formData) : null,
    ),
    archivedAt: null,
    fiscal: DEFAULT_UNIT_FISCAL,
    createdAt: now,
    updatedAt: now,
  }
  const created = await attempt(async () => {
    const db = await sessionDb()
    must(
      await db.from('units').insert({
        ...unitToRow(stored),
        ...unitPiiToRow({ mobile: parsed.mobile, email: parsed.email }),
      }),
    )
  })
  if (!created.ok) return { ok: false, error: created.error }
  await syncStripeSubscriptionQuantity(orgId)
  if (canAccessUnit(r.ctx.membership, unitId)) {
    await setActiveUnitCookie(unitId)
    await rememberLastUnit(r.ctx.membership.userId, orgId, unitId)
  }
  revalidatePath('/', 'layout')
  redirect(toRoute(settingsUrl('units')))
}

export async function updateUnit(unitId: string, formData: FormData): Promise<UnitMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseUnitForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const existing = await getUnitById(r.ctx.membership.orgId, unitId)
  if (!existing) return { ok: false, error: 'Unidade não encontrada' }

  const slug = await resolveUnitSlug({
    orgId: r.ctx.membership.orgId,
    desired: parsed.slug,
    name: parsed.name,
    selfUnitId: unitId,
  })
  if (!slug) {
    return {
      ok: false,
      error: parsed.slug
        ? `Slug "${parsed.slug}" já está em uso nesta empresa. Escolha outro.`
        : 'Não foi possível gerar um slug único a partir do nome. Edite o slug manualmente.',
    }
  }

  const next: StoredUnit = {
    ...storedOf(existing),
    name: parsed.name,
    slug,
    address: parsed.address,
    timezone: inferTimezoneFromAddress(parsed.address.state, parsed.address.city),
    agenda: assembleAgenda(
      parsed.hoursMode,
      parsed.businessHours,
      existing.agenda,
      parsed.hoursMode === 'appointment' ? parseAppointmentConfig(formData) : null,
    ),
    updatedAt: new Date().toISOString(),
  }
  const updated = await attempt(() =>
    saveUnit(next, { mobile: parsed.mobile, email: parsed.email }),
  )
  if (!updated.ok) return { ok: false, error: updated.error }
  revalidatePath('/', 'layout')
  redirect(toRoute(settingsUrl('units')))
}

export type SlugCheck =
  | { ok: true; available: true }
  | { ok: true; available: false; reason: 'taken' | 'reserved' | 'invalid' }
  | { ok: false; error: string }

export async function checkUnitSlugAvailability(
  slug: string,
  selfUnitId: string | null,
): Promise<SlugCheck> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const candidate = slug.trim().toLowerCase()
  if (candidate.length === 0) return { ok: true, available: false, reason: 'invalid' }
  if (!isValidUnitSlug(candidate)) {
    return { ok: true, available: false, reason: 'invalid' }
  }
  const existing = await listUnitSlugs(r.ctx.membership.orgId)
  const collides = existing.some((u) => u.slug === candidate && u.id !== selfUnitId)
  return collides ? { ok: true, available: false, reason: 'taken' } : { ok: true, available: true }
}

const WIZARD_STEPS = ['identity', 'address', 'hours', 'agenda', 'review'] as const
const WIZARD_MODES = ['appointment', 'fixed', 'always_open'] as const

type WizardStep = (typeof WIZARD_STEPS)[number]
type WizardMode = (typeof WIZARD_MODES)[number]

export type UnitWizardTelemetry =
  | { event: 'opened' }
  | { event: 'step_completed'; step: string; mode: string | null }
  | { event: 'abandoned'; lastStep: string }
  | { event: 'cost_acknowledged' }

function isWizardStep(value: string): value is WizardStep {
  return (WIZARD_STEPS as readonly string[]).includes(value)
}

function isWizardMode(value: string): value is WizardMode {
  return (WIZARD_MODES as readonly string[]).includes(value)
}

export async function trackUnitWizardEvent(input: UnitWizardTelemetry): Promise<void> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return
  const base = { org_id: r.ctx.membership.orgId, user_id: r.ctx.session.uid }
  switch (input.event) {
    case 'opened':
      track('unit_wizard_opened', base)
      return
    case 'step_completed': {
      if (!isWizardStep(input.step)) return
      const mode = input.mode !== null && isWizardMode(input.mode) ? input.mode : null
      track('unit_wizard_step_completed', { ...base, step: input.step, mode })
      return
    }
    case 'abandoned':
      if (!isWizardStep(input.lastStep)) return
      track('unit_wizard_abandoned', { ...base, last_step: input.lastStep })
      return
    case 'cost_acknowledged':
      track('unit_wizard_cost_acknowledged', base)
      return
  }
}

export type UnitAdditionCostResult =
  { ok: true; cost: UnitAdditionCost } | { ok: false; error: string }

export async function getUnitAdditionCostPreview(): Promise<UnitAdditionCostResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const cost = await getUnitAdditionCost(r.ctx.membership.orgId)
  return { ok: true, cost }
}

export async function deleteUnit(unitId: string): Promise<UnitMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId

  if (!(await canDeleteUnit(orgId, unitId))) {
    return archiveUnit(unitId)
  }

  try {
    const db = await sessionDb()
    must(await db.from('units').delete().eq('org_id', orgId).eq('id', unitId))
  } catch (err) {
    if (isForeignKeyViolation(err)) {
      return {
        ok: false,
        error:
          'Não é possível excluir esta unidade: há registros vinculados a ela (vendas, assinaturas, agendamentos ou caixa). Arquive-a ou remova os dependentes primeiro.',
      }
    }
    return { ok: false as const, error: messageForCategory(classifyError(err)) }
  }
  await syncStripeSubscriptionQuantity(orgId)
  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function archiveUnit(unitId: string, archived = true): Promise<UnitMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  if (!archived) {
    const quotaError = await assertActiveUnitQuota(orgId)
    if (quotaError) return { ok: false, error: quotaError }
  }
  const archivedAt = archived ? new Date().toISOString() : null
  const existing = await getUnitById(orgId, unitId)
  if (!existing) return { ok: false, error: 'Unidade não encontrada' }
  const res = await attempt(() =>
    saveUnit({ ...storedOf(existing), archivedAt, updatedAt: new Date().toISOString() }, null),
  )
  if (!res.ok) return { ok: false, error: res.error }
  await syncStripeSubscriptionQuantity(r.ctx.membership.orgId)
  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function getUnitPublishReadiness(
  orgId: string,
  unitId: string,
): Promise<UnitPublishReadiness> {
  const [unit, catalogItems, hasOperationalMemberOperation] = await Promise.all([
    getUnitById(orgId, unitId),
    listCatalogItems(orgId),
    hasOperationalMemberOperationInUnit(orgId, unitId),
  ])

  const hasPublicService = catalogItems
    .filter(isCatalogService)
    .some(
      (s) => s.active && s.publicVisible && Array.isArray(s.unitIds) && s.unitIds.includes(unitId),
    )

  return computeUnitPublishReadiness({
    hasAddressAndHours: unit != null && unitHasAddressAndHours(unit),
    hasPublicService,
    hasOperationalMemberOperation,
  })
}
