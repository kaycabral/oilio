import 'server-only'

import type { SubscriptionPlan } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import {
  subscriptionPlanIncludedCategoryRows,
  subscriptionPlanIncludedItemRows,
  subscriptionPlanToRow,
  subscriptionPlanUnitAllowlistRows,
} from '@/shared/db/mappers/subscription-plan'
import { must } from '@/shared/db/query'

const JUNCTIONS = [
  'plan_included_items',
  'plan_included_categories',
  'plan_unit_allowlist',
] as const

async function clearJunctions(orgId: string, planId: string): Promise<void> {
  const db = await sessionDb()
  for (const table of JUNCTIONS) {
    must(await db.from(table).delete().eq('org_id', orgId).eq('plan_id', planId))
  }
}

async function insertJunctions(plan: SubscriptionPlan): Promise<void> {
  const db = await sessionDb()
  const items = subscriptionPlanIncludedItemRows(plan)
  if (items.length > 0) must(await db.from('plan_included_items').insert(items))
  const categories = subscriptionPlanIncludedCategoryRows(plan)
  if (categories.length > 0) must(await db.from('plan_included_categories').insert(categories))
  const units = subscriptionPlanUnitAllowlistRows(plan)
  if (units.length > 0) must(await db.from('plan_unit_allowlist').insert(units))
}

export async function insertPlan(plan: SubscriptionPlan): Promise<void> {
  const db = await sessionDb()
  must(await db.from('subscription_plans').insert(subscriptionPlanToRow(plan)))
  await insertJunctions(plan)
}

/** @remarks Rewrites the plan row and its coverage/allowlist junctions from `plan`. */
export async function savePlan(plan: SubscriptionPlan): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('subscription_plans')
      .update(subscriptionPlanToRow(plan))
      .eq('org_id', plan.orgId)
      .eq('id', plan.id),
  )
  await clearJunctions(plan.orgId, plan.id)
  await insertJunctions(plan)
}

export async function setPlanArchivedAt(
  orgId: string,
  planId: string,
  archivedAt: string | null,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('subscription_plans')
      .update({ archived_at: archivedAt, updated_at: new Date().toISOString() })
      .eq('org_id', orgId)
      .eq('id', planId),
  )
}

export async function deletePlanRow(orgId: string, planId: string): Promise<void> {
  await clearJunctions(orgId, planId)
  const db = await sessionDb()
  must(await db.from('subscription_plans').delete().eq('org_id', orgId).eq('id', planId))
}
