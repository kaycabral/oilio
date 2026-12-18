import { loadStuckNfceOrderIds } from '@/features/fiscal/adapters/load-stuck-nfce'
import { StuckNfceBanner } from '@/features/fiscal/ui/StuckNfceBanner'
import { loadOrdersPage } from '@/features/orders/adapters/load-orders'
import { OrdersList } from '@/features/orders/ui/OrdersList'
import { NewUnitButton } from '@/features/units/ui/NewUnitButton'
import { EmptyState, Main, PageHeader } from '@cbrl/design'
import { Store } from 'lucide-react'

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
          actionSlot={<NewUnitButton />}
        />
      </Main>
    )
  }

  const stuckNfce = await loadStuckNfceOrderIds(data.orgId, data.unitId)

  return (
    <Main width="default">
      <OrdersList
        notice={stuckNfce.length > 0 ? <StuckNfceBanner orderIds={stuckNfce} /> : undefined}
        orders={data.orders}
        customers={data.customers}
        filter={data.filter}
        searchQuery={data.searchQuery}
        isFiltered={data.state === 'filtered-empty'}
      />
    </Main>
  )
}
