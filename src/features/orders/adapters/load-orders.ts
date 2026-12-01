import type { Customer, Order } from '@/domain'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { orderFromRow } from '@/shared/db/mappers/order'
import { must } from '@/shared/db/query'
import { filterBySearch } from '@/shared/list/filter-by-search'
import { resolveListSurfaceState } from '@/shared/list/list-page-state'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { listCustomersForOrg } from '@/shared/org/customer-read'
import { getActiveOrgContext } from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { redirect } from 'next/navigation'
import 'server-only'

export type OrdersFilter = 'open' | 'closed' | 'all'

export type OrdersPageData =
  | { kind: 'no-unit' }
  | {
      kind: 'list'
      filter: OrdersFilter
      filterLabel: string
      searchQuery: string
      isAgendaVertical: boolean
      state: ReturnType<typeof resolveListSurfaceState>
      orders: Order[]
      customers: Record<string, Customer>
    }

export async function loadOrdersPage(searchParams: {
  status?: string
  q?: string
}): Promise<OrdersPageData> {
  if (!isSupabaseConfigured()) redirect('/')

  const session = await getSessionUser()
  if (!session) redirect('/login')

  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) redirect('/onboarding')

  const filter: OrdersFilter =
    searchParams.status === 'closed' || searchParams.status === 'open' ? searchParams.status : 'all'

  const { activeUnitId } = await resolveActiveUnit(ctx.membership)
  if (!activeUnitId) return { kind: 'no-unit' }

  const orgId = ctx.membership.orgId
  const org = await getOrg(orgId)
  const vertical = org?.vertical ?? 'barbershop'
  const isAgendaVertical = vertical === 'barbershop'

  const db = await sessionDb()
  let query = db.from('orders').select('*').eq('org_id', orgId).eq('unit_id', activeUnitId)
  if (filter !== 'all') query = query.eq('status', filter)
  const orderRows = must(await query.order('created_at', { ascending: false }).limit(100))
  const statusSlice = orderRows.map(orderFromRow)

  const allCustomers = await listCustomersForOrg(ctx.membership.orgId)
  const customers: Record<string, Customer> = Object.fromEntries(allCustomers.map((c) => [c.id, c]))

  const searchQuery = searchParams.q ?? ''
  const orders = filterBySearch(statusSlice, searchQuery, (o) =>
    o.customerId ? [customers[o.customerId]?.name] : [],
  )

  const visibleCount = orders.length
  let hasAnyData = visibleCount > 0
  if (!hasAnyData) {
    const anyOrder = must(
      await db.from('orders').select('id').eq('org_id', orgId).eq('unit_id', activeUnitId).limit(1),
    )
    hasAnyData = anyOrder.length > 0
  }
  const state = resolveListSurfaceState({ hasAnyData, visibleCount })
  const filterLabel = { open: 'Abertas', closed: 'Fechadas', all: 'Todas' }[filter]

  return {
    kind: 'list',
    filter,
    filterLabel,
    searchQuery,
    isAgendaVertical,
    state,
    orders,
    customers,
  }
}
