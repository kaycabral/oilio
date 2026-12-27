import {
  FREE_QUOTAS,
  type FreeLimits,
  type FreeQuota,
  quotaReachedMessage,
} from '@/domain/billing/free-quotas'
import { isAtLeast } from '@/domain/billing/tiers'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { getCurrentTier } from '@/shared/org/billing-read'
import { cache } from 'react'
import 'server-only'

export type { FreeQuota } from '@/domain/billing/free-quotas'

/** @remarks The Free limits from `free_quotas`, read once per request. */
export const loadFreeLimits = cache(async (): Promise<FreeLimits> => {
  const db = await sessionDb()
  const rows = must(await db.from('free_quotas').select('quota, max_count'))
  const byQuota = new Map(rows.map((row) => [row.quota, row.max_count]))
  const read = (quota: FreeQuota): number => {
    const limit = byQuota.get(quota)
    if (limit === undefined) throw new Error(`Missing free quota: ${quota}`)
    return limit
  }
  return {
    customers: read('customers'),
    catalogItems: read('catalogItems'),
    categories: read('categories'),
    plans: read('plans'),
    subscriptions: read('subscriptions'),
  }
})

async function countUsed(orgId: string, quota: FreeQuota, unitId: string | null): Promise<number> {
  const db = await sessionDb()
  const count = (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) =>
    q.then(({ count: c, error }) => {
      if (error) throw new Error(error.message)
      return c ?? 0
    })
  switch (quota) {
    case 'customers':
      return count(
        db
          .from('customers')
          .select('id', { count: 'exact', head: true })
          .eq('org_id', orgId)
          .is('archived_at', null)
          .is('deactivated_at', null),
      )
    case 'catalogItems':
      return count(
        db
          .from('catalog_items')
          .select('id', { count: 'exact', head: true })
          .eq('org_id', orgId)
          .is('archived_at', null),
      )
    case 'categories':
      if (unitId === null) return 0
      return count(
        db
          .from('categories')
          .select('id', { count: 'exact', head: true })
          .eq('org_id', orgId)
          .contains('unit_ids', JSON.stringify([unitId]))
          .is('archived_at', null),
      )
    case 'plans':
      return count(
        db
          .from('subscription_plans')
          .select('id', { count: 'exact', head: true })
          .eq('org_id', orgId)
          .is('archived_at', null),
      )
    case 'subscriptions':
      return count(
        db
          .from('subscriptions')
          .select('id', { count: 'exact', head: true })
          .eq('org_id', orgId)
          .in('status', ['active', 'past_due']),
      )
  }
}

/** @remarks `unitId` is the unit the new row enters: categories count per unit. */
export async function assertFreeQuota(
  orgId: string,
  quota: FreeQuota,
  unitId: string | null = null,
): Promise<string | null> {
  const tier = await getCurrentTier(orgId)
  if (isAtLeast(tier, 'pro')) return null
  const [used, limits] = await Promise.all([countUsed(orgId, quota, unitId), loadFreeLimits()])
  return used >= limits[quota] ? quotaReachedMessage(quota, limits[quota]) : null
}

/** @remarks The Free limits already used up, so the app can lock a create before its form opens. */
export async function listReachedFreeQuotas(
  orgId: string,
  unitId: string | null,
): Promise<FreeQuota[]> {
  const tier = await getCurrentTier(orgId)
  if (isAtLeast(tier, 'pro')) return []
  const [used, limits] = await Promise.all([
    Promise.all(FREE_QUOTAS.map((q) => countUsed(orgId, q, unitId))),
    loadFreeLimits(),
  ])
  return FREE_QUOTAS.filter((q, i) => (used[i] ?? 0) >= limits[q])
}

/** @remarks The upgrade message for a limit, with the current value from `free_quotas`. */
export async function freeQuotaMessage(quota: FreeQuota): Promise<string> {
  const limits = await loadFreeLimits()
  return quotaReachedMessage(quota, limits[quota])
}
