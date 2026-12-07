import { isAtLeast } from '@/domain/billing/tiers'
import { sessionDb } from '@/shared/db/client'
import { getCurrentTier } from '@/shared/org/billing-read'
import 'server-only'

export const FREE_LIMITS = {
  customers: 100,
  catalogItems: 20,
  categories: 5,
  plans: 1,
  subscriptions: 5,
} as const

export type FreeQuota = keyof typeof FREE_LIMITS

const QUOTA_ERROR: Record<FreeQuota, string> = {
  customers: `O plano Grátis permite até ${FREE_LIMITS.customers} clientes. Faça upgrade para o Pro para cadastrar mais.`,
  catalogItems: `O plano Grátis permite até ${FREE_LIMITS.catalogItems} serviços e produtos. Faça upgrade para o Pro para cadastrar mais.`,
  categories: `O plano Grátis permite até ${FREE_LIMITS.categories} categorias. Faça upgrade para o Pro para criar mais.`,
  plans: `O plano Grátis permite ${FREE_LIMITS.plans} plano de assinatura. Faça upgrade para o Pro para criar mais.`,
  subscriptions: `O plano Grátis permite até ${FREE_LIMITS.subscriptions} assinantes ativos. Faça upgrade para o Pro para adicionar mais.`,
}

async function countUsed(orgId: string, quota: FreeQuota): Promise<number> {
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
          .is('archived_at', null),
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
      return count(
        db
          .from('categories')
          .select('id', { count: 'exact', head: true })
          .eq('org_id', orgId)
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

export async function assertFreeQuota(orgId: string, quota: FreeQuota): Promise<string | null> {
  const tier = await getCurrentTier(orgId)
  if (isAtLeast(tier, 'pro')) return null
  const used = await countUsed(orgId, quota)
  return used >= FREE_LIMITS[quota] ? QUOTA_ERROR[quota] : null
}

/** @remarks The Free limits already used up, so the app can lock a create before its form opens. */
export async function listReachedFreeQuotas(orgId: string): Promise<FreeQuota[]> {
  const tier = await getCurrentTier(orgId)
  if (isAtLeast(tier, 'pro')) return []
  const quotas = Object.keys(FREE_LIMITS).filter((q): q is FreeQuota => q in FREE_LIMITS)
  const used = await Promise.all(quotas.map((q) => countUsed(orgId, q)))
  return quotas.filter((q, i) => (used[i] ?? 0) >= FREE_LIMITS[q])
}
