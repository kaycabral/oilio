import { loadOrderDetail } from '@/features/orders/adapters/load-order-detail'
import { loadOrdersPage } from '@/features/orders/adapters/load-orders'
import { OrdersList } from '@/features/orders/ui/OrdersList'
import { EmptyState, Main, PageHeader } from '@cbrl/design'
import { Store } from 'lucide-react'
import Link from 'next/link'
import { connection } from 'next/server'

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; order?: string }>
}) {
  await connection()
  const params = await searchParams
  const [data, openOrder] = await Promise.all([
    loadOrdersPage(params),
    params.order ? loadOrderDetail(params.order) : Promise.resolve(null),
  ])

  if (data.kind === 'no-unit') {
    return (
      <Main width="default">
        <PageHeader title="Vendas" />
        <EmptyState
          icon={<Store />}
          title="Nenhuma unidade ativa"
          description="Cadastre uma unidade para registrar vendas e atendimentos."
          actionSlot={<Link href="/units/new">Nova unidade</Link>}
        />
      </Main>
    )
  }

  const { filter, searchQuery, state, orders, customers } = data

  return (
    <Main width="default">
      <OrdersList
        orders={orders}
        customers={customers}
        filter={filter}
        searchQuery={searchQuery}
        isFiltered={state === 'filtered-empty'}
        openOrder={openOrder}
      />
    </Main>
  )
}
