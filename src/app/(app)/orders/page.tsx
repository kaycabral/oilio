import { loadOrdersPage } from '@/features/orders/adapters/load-orders'
import { OrdersList } from '@/features/orders/ui/OrdersList'
import { EmptyState, Main, PageHeader } from '@cbrl/design'
import { Store } from 'lucide-react'
import Link from 'next/link'
import { connection } from 'next/server'

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>
}) {
  await connection()
  const data = await loadOrdersPage(await searchParams)

  if (data.kind === 'no-unit') {
    return (
      <Main width="default">
        <div className="space-y-6">
          <PageHeader title="Vendas" />
          <EmptyState
            icon={<Store />}
            title="Nenhuma unidade ativa"
            description="Cadastre uma unidade para registrar vendas e atendimentos."
            actionSlot={<Link href="/units/new">Cadastrar unidade</Link>}
          />
        </div>
      </Main>
    )
  }

  const { filter, searchQuery, isAgendaVertical, state, orders, customers } = data

  return (
    <Main width="default">
      <OrdersList
        orders={orders}
        customers={customers}
        filter={filter}
        searchQuery={searchQuery}
        isAgendaVertical={isAgendaVertical}
        isFiltered={state === 'filtered-empty'}
      />
    </Main>
  )
}
