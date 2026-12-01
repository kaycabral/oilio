import { SubscriptionPlan } from '@/domain/types/subscription-plan'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull, toJsonOrNull, toJsonValue } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeSubscriptionPlan = Schema.decodeUnknownSync(SubscriptionPlan)

export function subscriptionPlanFromRow(row: Tables<'subscription_plans'>): SubscriptionPlan {
  return decodeSubscriptionPlan({
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    description: row.description,
    priceCents: row.price_cents,
    billingCycle: row.billing_cycle,
    active: row.active,
    archivedAt: isoOrNull(row.archived_at),
    usageLimit: row.usage_limit,
    includedItemIds: row.included_item_ids,
    includedCategoryIds: row.included_category_ids,
    ...(row.unit_allowlist === null ? {} : { unitAllowlist: row.unit_allowlist }),
    ...(row.allowed_time_scope === null ? {} : { allowedTimeScope: row.allowed_time_scope }),
    ...(row.booking_limits === null ? {} : { bookingLimits: row.booking_limits }),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function subscriptionPlanToRow(plan: SubscriptionPlan): TablesInsert<'subscription_plans'> {
  return {
    org_id: plan.orgId,
    id: plan.id,
    name: plan.name,
    description: plan.description,
    price_cents: plan.priceCents,
    billing_cycle: plan.billingCycle,
    active: plan.active,
    archived_at: plan.archivedAt,
    usage_limit_kind: plan.usageLimit.kind,
    usage_limit: toJsonValue(plan.usageLimit),
    included_item_ids: toJsonValue(plan.includedItemIds),
    included_category_ids: toJsonValue(plan.includedCategoryIds),
    unit_allowlist: toJsonOrNull(plan.unitAllowlist),
    allowed_time_scope: toJsonOrNull(plan.allowedTimeScope),
    booking_limits: toJsonOrNull(plan.bookingLimits),
    created_at: plan.createdAt,
    updated_at: plan.updatedAt,
  }
}

export function subscriptionPlanIncludedItemRows(
  plan: SubscriptionPlan,
): TablesInsert<'plan_included_items'>[] {
  return plan.includedItemIds.map((itemId) => ({
    org_id: plan.orgId,
    plan_id: plan.id,
    item_id: itemId,
  }))
}

export function subscriptionPlanIncludedCategoryRows(
  plan: SubscriptionPlan,
): TablesInsert<'plan_included_categories'>[] {
  return plan.includedCategoryIds.map((categoryId) => ({
    org_id: plan.orgId,
    plan_id: plan.id,
    category_id: categoryId,
  }))
}

export function subscriptionPlanUnitAllowlistRows(
  plan: SubscriptionPlan,
): TablesInsert<'plan_unit_allowlist'>[] {
  if (plan.unitAllowlist == null) return []
  return plan.unitAllowlist.map((unitId) => ({
    org_id: plan.orgId,
    plan_id: plan.id,
    unit_id: unitId,
  }))
}
