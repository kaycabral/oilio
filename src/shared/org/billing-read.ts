import type { Tier } from '@/domain/billing/tiers'
import { orgTier, type UnitPlan, unitPlan } from '@/domain/billing/unit-plan'
import type { StoredOrgBilling } from '@/domain/types/org-billing'
import type { StoredUnitBilling } from '@/domain/types/unit-billing'
import { sessionDb } from '@/shared/db/client'
import { orgBillingFromRow } from '@/shared/db/mappers/org-billing'
import { unitBillingFromRow } from '@/shared/db/mappers/unit-billing'
import { must } from '@/shared/db/query'
import { ACTIVE_UNIT_COOKIE_NAME } from '@/shared/org/active-unit'
import { cookies } from 'next/headers'
import 'server-only'

export function freeOrgBilling(orgId: string): StoredOrgBilling {
  return {
    id: orgId,
    orgId,
    tier: 'free',
    status: 'active',
    billingCycle: null,
    unitQuantity: 1,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    paymentDueSince: null,
    createdAt: '',
    updatedAt: '',
  }
}

/** @remarks The org's billing row: its Stripe customer (subscriptions live per unit). */
export async function getOrgBilling(orgId: string): Promise<StoredOrgBilling> {
  const db = await sessionDb()
  const row = must(await db.from('org_billing').select('*').eq('org_id', orgId).maybeSingle())
  return row ? orgBillingFromRow(row) : freeOrgBilling(orgId)
}

export async function getUnitBilling(
  orgId: string,
  unitId: string,
): Promise<StoredUnitBilling | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('unit_billing')
      .select('*')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .maybeSingle(),
  )
  return row ? unitBillingFromRow(row) : null
}

export type UnitPlanEntry = { unitId: string; billing: StoredUnitBilling | null; plan: UnitPlan }

/** @remarks The plan of every active unit of the org, from one read of each table. */
export async function listUnitPlans(orgId: string, now = new Date()): Promise<UnitPlanEntry[]> {
  const db = await sessionDb()
  const [units, billings, holds] = await Promise.all([
    db.from('units').select('id').eq('org_id', orgId).is('archived_at', null),
    db.from('unit_billing').select('*').eq('org_id', orgId),
    db.from('unit_billing_holds').select('unit_id').eq('org_id', orgId),
  ])
  const unitIds = must(units).map((u) => u.id)
  const byUnit = new Map(must(billings).map((row) => [row.unit_id, unitBillingFromRow(row)]))
  const held = new Set(must(holds).map((h) => h.unit_id))
  return unitIds.map((unitId) => {
    const billing = byUnit.get(unitId) ?? null
    return {
      unitId,
      billing,
      plan: unitPlan({ billing, held: held.has(unitId), activeUnitCount: unitIds.length, now }),
    }
  })
}

export const FREE_UNIT_PLAN: UnitPlan = {
  tier: 'free',
  standing: { phase: 'ok', restrictsAt: null, daysLeft: 0 },
  paused: false,
}

/** @remarks The plan the unit runs on; an unknown or archived unit is Free. */
export async function getUnitPlan(orgId: string, unitId: string | null): Promise<UnitPlan> {
  if (!unitId) return FREE_UNIT_PLAN
  const entry = (await listUnitPlans(orgId)).find((e) => e.unitId === unitId)
  return entry?.plan ?? FREE_UNIT_PLAN
}

/** @remarks The tier org-wide features follow: the best plan among the units still running. */
export async function getOrgTier(orgId: string): Promise<Tier> {
  return orgTier((await listUnitPlans(orgId)).map((e) => e.plan))
}

/** @remarks
 * The tier of the unit the user is working in (per-unit billing, #240): limits
 * and Pro features follow the active unit, falling back to the first running unit.
 */
export async function getCurrentTier(orgId: string): Promise<Tier> {
  const plans = await listUnitPlans(orgId)
  const cookieUnitId = (await cookies()).get(ACTIVE_UNIT_COOKIE_NAME)?.value
  const entry = plans.find((e) => e.unitId === cookieUnitId) ?? plans[0]
  return entry?.plan.tier ?? 'free'
}
