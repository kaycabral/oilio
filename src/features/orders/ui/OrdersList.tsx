'use client'

import type { Customer, Order } from '@/domain'
import { NewSaleSubmit } from '@/features/orders/ui/NewSaleButton'
import {
  ORDER_STATUS_LABEL,
  ORDER_STATUS_TONE,
  OrderDialog,
  type OrderDetailProps,
} from '@/features/orders/ui/OrderDialog'
import { PAGINATION_LABELS_PTBR } from '@/shared/list/pagination-labels'
import { useClientPagination } from '@/shared/list/use-client-pagination'
import { useListUrlControls } from '@/shared/list/use-list-url-controls'
import { formatRelativeDate } from '@/shared/relative-date'
import { Badge, FilterMenu, List, PageHeader, ToolbarSearch } from '@cbrl/design'
import { Clock, Plus, Receipt } from 'lucide-react'

import type { OrdersFilter } from '@/features/orders/adapters/load-orders'
import { formatBRLFromCents } from '@cbrl/br/money'

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function OrdersList({
  orders,
  customers,
  filter,
  searchQuery,
  isFiltered,
  openOrder,
}: {
  orders: Order[]
  customers: Record<string, Customer>
  filter: OrdersFilter
  searchQuery: string
  isFiltered: boolean
  openOrder: OrderDetailProps | null
}) {
  const { setParams } = useListUrlControls()
  const { page, pageCount, pageItems, onPageChange } = useClientPagination(orders, {
    resetKey: `${filter}|${searchQuery}`,
  })

  const header = (
    <PageHeader
      title="Vendas"
      primaryAction={{
        label: 'Nova venda',
        icon: Plus,
        render: (children) => <NewSaleSubmit>{children}</NewSaleSubmit>,
      }}
      toolbar={
        <>
          <ToolbarSearch
            value={searchQuery}
            onSearch={(value) => setParams({ q: value || null })}
            placeholder="Buscar por cliente…"
          />
          <FilterMenu
            activeCount={filter === 'all' ? 0 : 1}
            onClear={() => setParams({ status: null })}
            layout="flat"
            filters={[
              {
                key: 'status',
                label: 'Status',
                value: filter === 'all' ? '' : filter,
                onChange: (value: string) => setParams({ status: value || null }),
                options: [
                  { value: '', label: 'Todas' },
                  { value: 'open', label: 'Abertas' },
                  { value: 'closed', label: 'Fechadas' },
                ],
              },
            ]}
          />
        </>
      }
    />
  )

  return (
    <>
      {openOrder ? (
        <OrderDialog
          key={openOrder.order.id}
          {...openOrder}
          onClose={() => setParams({ order: null })}
        />
      ) : null}
      <List
        items={pageItems}
        getKey={(o) => o.id}
        isFiltered={isFiltered}
        header={header}
        pagination={{ page, pageCount, onPageChange, labels: PAGINATION_LABELS_PTBR }}
        empty={{
          icon: <Receipt />,
          title: 'Nenhuma venda registrada',
          description: 'Registre a primeira venda desta unidade.',
          actionSlot: <NewSaleSubmit>Nova venda</NewSaleSubmit>,
        }}
        filteredEmpty={{
          title: 'Nenhuma venda corresponde a esses filtros.',
          action: { label: 'Limpar filtros', onClick: () => setParams({ q: null, status: null }) },
        }}
        renderItem={(o) => {
          const customer = o.customerId ? customers[o.customerId] : null
          const customerLabel = o.customerId
            ? (customer?.name ?? 'Cliente removido')
            : 'Venda avulsa'
          const itemCount = o.items.length
          const isClosed = o.status === 'closed' && o.closedAt != null
          const dateIso = isClosed && o.closedAt ? o.closedAt : o.createdAt
          return {
            icon: <Receipt />,
            title: customerLabel,
            badge: (
              <Badge variant={ORDER_STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
            ),
            description: `${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`,
            meta: (
              <span
                className="inline-flex items-center gap-1"
                title={`${isClosed ? 'Fechada' : 'Aberta'} em ${formatDateTime(dateIso)}`}
              >
                <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="sr-only">{isClosed ? 'Fechada em ' : 'Aberta em '}</span>
                {formatRelativeDate(dateIso)}
              </span>
            ),
            trailing: formatBRLFromCents(o.totalCents),
            trailingHint:
              o.discountCents > 0 ? `desc. ${formatBRLFromCents(o.discountCents)}` : undefined,
            onClick: () => setParams({ order: o.id }),
          }
        }}
      />
    </>
  )
}
