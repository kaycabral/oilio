import { loadOrdersPage } from '@/features/orders/adapters/load-orders'
import { OrdersList } from '@/features/orders/ui/OrdersList'
import { EmptyState, Main, PageHeader } from '@cbrl/design'
import { Store } from 'lucide-react'
import Link from 'next/link'

export async function OrdersListSection({ params }: { params: { status?: string; q?: string } }) {
  const data = await loadOrdersPage(params)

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

  return (
    <Main width="default">
      <OrdersList
        orders={data.orders}
        customers={data.customers}
        filter={data.filter}
        searchQuery={data.searchQuery}
        isFiltered={data.state === 'filtered-empty'}
      />
    </Main>
  )
}
