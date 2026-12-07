import { callsOf, fakeDb } from '@/shared/db/test/fake-db'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ db: null as ReturnType<typeof fakeDb> | null }))
vi.mock('@/shared/db/client', () => ({ sessionDb: () => Promise.resolve(mocks.db) }))

import {
  loadActiveSubscriptionForCustomer,
  loadCommissionsForOrder,
  loadOpenOrdersForOrg,
  loadOrderById,
} from './order-financial-read'

const ORDER_ROW = {
  org_id: 'org-1',
  id: 'o1',
  unit_id: 'u1',
  customer_id: 'c1',
  appointment_id: null,
  status: 'open',
  closed_at: null,
  sent_at: null,
  number: 1,
  payment_method: null,
  discount_cents: 0,
  subtotal_cents: 0,
  total_cents: 0,
  items: [],
  created_at: '2026-06-01T00:00:00.000Z',
  updated_at: '2026-06-01T00:00:00.000Z',
}
const COMMISSION_ROW = {
  org_id: 'org-1',
  id: 'com-1',
  order_id: 'o1',
  order_item_id: 'it-1',
  attributed_user_id: 'u1',
  attributed_member_name: 'Zé',
  item_kind: 'service',
  item_name: 'Corte',
  item_total_cents: 5000,
  commission_kind: 'percentage',
  commission_value: 50,
  amount_cents: 2500,
  liquidation_status: 'pendente',
  paid_at: null,
  payment_proof: null,
  created_at: '2026-06-01T12:00:00.000Z',
}

let rows: Record<string, unknown>[] = []

beforeEach(() => {
  rows = []
  mocks.db = fakeDb(() => rows)
})

describe('order-financial-read', () => {
  it('loadOrderById maps the orders row, null when missing', async () => {
    rows = [ORDER_ROW]
    expect(await loadOrderById('org-1', 'o1')).toMatchObject({ id: 'o1', status: 'open' })
    expect(callsOf(mocks.db?.queries[0], 'eq')).toEqual([
      ['org_id', 'org-1'],
      ['id', 'o1'],
    ])
    rows = []
    expect(await loadOrderById('org-1', 'o1')).toBeNull()
  })

  it('loadOpenOrdersForOrg and loadCommissionsForOrder map rows', async () => {
    rows = [ORDER_ROW]
    expect(await loadOpenOrdersForOrg('org-1')).toHaveLength(1)
    rows = [COMMISSION_ROW]
    expect(await loadCommissionsForOrder('org-1', 'o1')).toEqual([
      expect.objectContaining({ id: 'com-1', amountCents: 2500 }),
    ])
  })

  it('loadActiveSubscriptionForCustomer filters active subscriptions', async () => {
    rows = []
    expect(await loadActiveSubscriptionForCustomer('org-1', 'c1')).toBeNull()
    expect(callsOf(mocks.db?.queries[0], 'eq')).toContainEqual(['status', 'active'])
  })
})
