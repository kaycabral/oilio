export const FREE_QUOTAS = [
  'customers',
  'catalogItems',
  'categories',
  'plans',
  'subscriptions',
] as const

export type FreeQuota = (typeof FREE_QUOTAS)[number]

export type FreeLimits = Readonly<Record<FreeQuota, number>>

export function isFreeQuota(value: string): value is FreeQuota {
  return (FREE_QUOTAS as readonly string[]).includes(value)
}

const NOUN: Record<FreeQuota, { one: string; many: string }> = {
  customers: { one: 'cliente', many: 'clientes' },
  catalogItems: { one: 'serviço ou produto', many: 'serviços e produtos' },
  categories: { one: 'categoria', many: 'categorias' },
  plans: { one: 'plano de assinatura', many: 'planos de assinatura' },
  subscriptions: { one: 'assinante ativo', many: 'assinantes ativos' },
}

export function quotaAmount(quota: FreeQuota, count: number): string {
  const noun = NOUN[quota]
  return `${count} ${count === 1 ? noun.one : noun.many}`
}

export const QUOTA_REACHED_TITLE = 'Limite do Grátis atingido'

export function quotaReachedMessage(quota: FreeQuota, limit: number): string {
  return `O plano Grátis permite até ${quotaAmount(quota, limit)}. Assine o Pro para ter ${NOUN[quota].many} sem limite.`
}
