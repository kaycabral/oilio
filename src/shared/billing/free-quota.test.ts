import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getCurrentTier: vi.fn<() => Promise<'free' | 'pro' | 'max'>>(),
  rows: vi.fn<(table: string) => Record<string, unknown>[]>(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/shared/db/client', async () => {
  const { fakeDb } = await import('@/shared/db/test/fake-db')
  return { sessionDb: () => Promise.resolve(fakeDb((q) => mocks.rows(q.table))) }
})
vi.mock('@/shared/org/billing-read', () => ({ getCurrentTier: mocks.getCurrentTier }))

import { assertFreeQuota } from './free-quota'

const LIMITS = { customers: 7, catalogItems: 20, categories: 5, plans: 1, subscriptions: 5 }
const LIMIT_ROWS = Object.entries(LIMITS).map(([quota, max_count]) => ({ quota, max_count }))

function countRows(n: number) {
  return (table: string) => (table === 'free_quotas' ? LIMIT_ROWS : rowsOf(n))
}

const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('assertFreeQuota', () => {
  it('never limits a paid tier (and skips the count)', async () => {
    for (const tier of ['pro', 'max'] as const) {
      mocks.getCurrentTier.mockResolvedValue(tier)
      expect(await assertFreeQuota('org-1', 'customers')).toBeNull()
    }
    expect(mocks.rows).not.toHaveBeenCalled()
  })

  it('allows a Free org below the limit', async () => {
    mocks.getCurrentTier.mockResolvedValue('free')
    mocks.rows.mockImplementation(countRows(LIMITS.categories - 1))
    expect(await assertFreeQuota('org-1', 'categories', 'unit-1')).toBeNull()
  })

  it('counts no category outside a unit', async () => {
    mocks.getCurrentTier.mockResolvedValue('free')
    mocks.rows.mockImplementation(countRows(LIMITS.categories))
    expect(await assertFreeQuota('org-1', 'categories')).toBeNull()
  })

  it.each([
    ['customers', 'customers', '7 clientes'],
    ['catalogItems', 'catalog_items', '20 serviços e produtos'],
    ['categories', 'categories', '5 categorias'],
    ['plans', 'subscription_plans', '1 plano'],
    ['subscriptions', 'subscriptions', '5 assinantes'],
  ] as const)(
    'blocks a Free org at the %s limit with an upgrade message',
    async (quota, table, text) => {
      mocks.getCurrentTier.mockResolvedValue('free')
      mocks.rows.mockImplementation(countRows(LIMITS[quota]))
      const error = await assertFreeQuota('org-1', quota, 'unit-1')
      expect(mocks.rows).toHaveBeenCalledWith(table)
      expect(error).toContain(text)
      expect(error).toContain('Pro')
    },
  )
})
