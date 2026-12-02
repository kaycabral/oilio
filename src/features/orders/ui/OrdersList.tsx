'use client'

import { RowActions } from '@/components/RowActions'
import type { Customer, Order, OrderStatus } from '@/domain'
import { createOrderFormAction } from '@/features/orders/adapters/orders.actions'
import { NewSaleButton, NewSaleSubmit } from '@/features/orders/ui/NewSaleButton'
import { FilteredEmpty } from '@/shared/list/FilteredEmpty'
import { PAGINATION_LABELS_PTBR } from '@/shared/list/pagination-labels'
import { ToolbarSearch } from '@/shared/list/ToolbarSearch'
import { useClientPagination } from '@/shared/list/use-client-pagination'
import { useListUrlControls } from '@/shared/list/use-list-url-controls'
import { formatRelativeDate } from '@/shared/relative-date'
import { toRoute } from '@/shared/routes'
import { Badge, EmptyState, FilterMenu, List, PageHeader } from '@cbrl/design'
import { Clock, Plus, Receipt } from 'lucide-react'
import Link from 'next/link'
import type { ComponentProps } from 'react'

import type { OrdersFilter } from '@/features/orders/adapters/load-orders'
import { formatBRLFromCents } from '@cbrl/br/money'

const STATUS_LABEL: Record<OrderStatus, string> = {
  open: 'Aberta',
  closed: 'Fechada',
  cancelled: 'Cancelada',
}

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>['variant']>

const STATUS_TONE: Record<OrderStatus, BadgeVariant> = {
  open: 'success',
  closed: 'secondary',
  cancelled: 'destructive',
}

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
  isAgendaVertical,
  isFiltered,
}: {
  orders: Order[]
  customers: Record<string, Customer>
  filter: OrdersFilter
  searchQuery: string
  isAgendaVertical: boolean
  isFiltered: boolean
}) {
  const { setParams } = useListUrlControls()
  const { page, pageCount, pageItems, onPageChange } = useClientPagination(orders, {
    resetKey: `${filter}|${searchQuery}`,
  })

  const header = (
    <PageHeader
      title="Vendas"
      description={
        isAgendaVertical ? (
          <>
            Ou inicie um atendimento na{' '}
            <Link href={toRoute('/agenda')} className="underline underline-offset-2">
              Agenda
            </Link>
            .
          </>
        ) : undefined
      }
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

  if (pageItems.length === 0 && isFiltered) {
    return <FilteredEmpty header={header} title="Nenhuma venda para o filtro atual." />
  }

  return (
    <List
      items={pageItems}
      getKey={(o) => o.id}
      isFiltered={isFiltered}
      header={header}
      pagination={{ page, pageCount, onPageChange, labels: PAGINATION_LABELS_PTBR }}
      empty={
        <div className="flex flex-col items-center gap-4">
          <EmptyState
            icon={<Receipt />}
            title="Nenhuma venda registrada"
            description="Registre a primeira venda desta unidade."
          />
          <form action={createOrderFormAction}>
            <NewSaleButton />
          </form>
        </div>
      }
      filteredEmpty={{ title: 'Nenhuma venda para o filtro atual.' }}
      renderItem={(o) => {
        const customer = o.customerId ? customers[o.customerId] : null
        const customerLabel = o.customerId ? (customer?.name ?? 'Cliente removido') : 'Venda avulsa'
        const itemCount = o.items.length
        const isClosed = o.status === 'closed' && o.closedAt != null
        const dateIso = isClosed && o.closedAt ? o.closedAt : o.createdAt
        return {
          icon: <Receipt />,
          title: customerLabel,
          badge: <Badge variant={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>,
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
          actions: (
            <RowActions
              label={`Ações da venda de ${customerLabel}`}
              actions={[{ kind: 'link', label: 'Ver detalhes', href: toRoute(`/orders/${o.id}`) }]}
            />
          ),
        }
      }}
    />
  )
}
