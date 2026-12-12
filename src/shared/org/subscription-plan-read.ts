import type { SubscriptionPlan } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { subscriptionPlanFromRow } from '@/shared/db/mappers/subscription-plan'
import { must } from '@/shared/db/query'

export async function listSubscriptionPlansForUnit(
  orgId: string,
  unitId: string,
): Promise<SubscriptionPlan[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('subscription_plans')
      .select('*')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .order('name'),
  )
  return rows.map(subscriptionPlanFromRow)
}

export async function getSubscriptionPlanById(
  orgId: string,
  planId: string,
): Promise<SubscriptionPlan | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('subscription_plans')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', planId)
      .maybeSingle(),
  )
  return row ? subscriptionPlanFromRow(row) : null
}

export async function anyPlanIncludesCategory(orgId: string, categoryId: string): Promise<boolean> {
  const db = await sessionDb()
  const { count, error } = await db
    .from('plan_included_categories')
    .select('category_id', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .eq('category_id', categoryId)
  if (error) throw error
  return (count ?? 0) > 0
}
