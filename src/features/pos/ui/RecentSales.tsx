'use client'

import { formatQuantityWithUnit, type PaymentMethod } from '@/domain'
import { nfceBuyerRequired } from '@/features/fiscal/core/order-invoices'
import { OrderNfcePanel } from '@/features/fiscal/ui/OrderNfcePanel'
import { formatOrderNumber } from '@/features/orders/core/quote'
import { CancelClosedSaleAction } from '@/features/orders/ui/OrderCancelAction'
import { printSale } from '@/features/orders/ui/print-sale'
import type { PosNfce } from '@/features/pos/adapters/load-pos'
import type { PosRecentSale } from '@/features/pos/adapters/load-recent-sales'
import { invoiceLabel, saleTimeLabel } from '@/features/pos/core/recent-sales'
import { hasLiveInvoice, isPrintable, saleInvoice } from '@/features/pos/core/sale-invoice'
import { toRoute } from '@/shared/routes'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Badge, Button, Dialog, SheetDialogContent } from '@cbrl/design'
import { ChevronLeft, Printer } from 'lucide-react'
import Link from 'next/link'

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  pix: 'PIX',
  debit_card: 'Débito',
  credit_card: 'Crédito',
}

function methodLabel(sale: PosRecentSale): string {
  const method = sale.order.paymentMethod
  return method ? METHOD_LABEL[method] : ''
}

export function RecentSales({
  open,
  onOpenChange,
  sales,
  selectedId,
  onSelect,
  nfce,
  canVoidSales,
  onPrint,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sales: readonly PosRecentSale[]
  selectedId: string | null
  onSelect: (orderId: string | null) => void
  nfce: PosNfce
  canVoidSales: boolean
  onPrint: (documentId: string) => void
}) {
  const selected = sales.find((sale) => sale.order.id === selectedId) ?? null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetDialogContent title="Últimas vendas" className="sm:max-w-xl">
        {selected ? (
          <SaleDetail
            sale={selected}
            nfce={nfce}
            canVoidSales={canVoidSales}
            onBack={() => onSelect(null)}
            onPrint={onPrint}
          />
        ) : (
          <SaleList sales={sales} timeZone={nfce.timeZone} onSelect={onSelect} />
        )}
      </SheetDialogContent>
    </Dialog>
  )
}

function SaleList({
  sales,
  timeZone,
  onSelect,
}: {
  sales: readonly PosRecentSale[]
  timeZone: string
  onSelect: (orderId: string) => void
}) {
  if (sales.length === 0) {
    return <p className="text-muted-foreground py-6 text-center text-sm">Nenhuma venda ainda.</p>
  }
  return (
    <ul aria-label="Vendas do caixa" className="divide-border-subtle flex flex-col divide-y">
      {sales.map((sale) => {
        const invoice = saleInvoice(sale.documents)
        return (
          <li key={sale.order.id}>
            <button
              type="button"
              onClick={() => onSelect(sale.order.id)}
              className="hover:bg-muted/60 flex w-full items-center justify-between gap-3 rounded-lg px-2 py-3 text-left"
            >
              <span className="flex min-w-0 flex-col">
                <span className="font-medium tabular-nums">
                  {formatBRLFromCents(sale.order.totalCents)}
                  <span className="text-muted-foreground font-normal">
                    {' · '}
                    {saleTimeLabel(sale.order.closedAt, timeZone)}
                    {methodLabel(sale) ? ` · ${methodLabel(sale)}` : ''}
                  </span>
                </span>
                <span className="text-muted-foreground truncate text-sm">
                  {sale.order.items.map((item) => item.name).join(', ')}
                </span>
              </span>
              <Badge variant="secondary">{invoiceLabel(invoice?.status ?? null)}</Badge>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function SaleDetail({
  sale,
  nfce,
  canVoidSales,
  onBack,
  onPrint,
}: {
  sale: PosRecentSale
  nfce: PosNfce
  canVoidSales: boolean
  onBack: () => void
  onPrint: (documentId: string) => void
}) {
  const { order } = sale
  const invoice = saleInvoice(sale.documents)
  const number = formatOrderNumber(order.number)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
          <ChevronLeft aria-hidden="true" />
          Vendas
        </Button>
        <span className="text-muted-foreground text-sm tabular-nums">
          {number ? `${number} · ` : ''}
          {saleTimeLabel(sale.order.closedAt, nfce.timeZone)}
        </span>
      </div>
      <ul aria-label="Itens" className="flex flex-col gap-1 text-sm">
        {order.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">
              {formatQuantityWithUnit(item.quantity, item.measureUnit ?? 'un')} × {item.name}
            </span>
            <span className="tabular-nums">{formatBRLFromCents(item.totalCents)}</span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between font-medium tabular-nums">
        <span>Total{methodLabel(sale) ? ` · ${methodLabel(sale)}` : ''}</span>
        <span>{formatBRLFromCents(order.totalCents)}</span>
      </p>
      {isPrintable(invoice) ? (
        <Button type="button" size="lg" onClick={() => onPrint(invoice.documentId)}>
          <Printer aria-hidden="true" />
          Reimprimir cupom
        </Button>
      ) : null}
      <Button type="button" size="lg" variant="outline" onClick={() => void printSale(order.id)}>
        <Printer aria-hidden="true" />
        Imprimir recibo
      </Button>
      {nfce.enabled ? (
        <OrderNfcePanel
          orderId={order.id}
          documents={sale.documents}
          defaultBuyerTaxId={null}
          buyerRequired={nfceBuyerRequired(order, nfce.buyerIdThresholdCents)}
          canCharge
          cancelWindow={{ state: nfce.unitState, timeZone: nfce.timeZone }}
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link href={toRoute(`/orders/${order.id}`)}>Abrir em Vendas</Link>
        </Button>
        {canVoidSales ? (
          <CancelClosedSaleAction
            orderId={order.id}
            hasNfce={hasLiveInvoice(invoice) && invoice?.status !== 'cancelled'}
            onCancelled={onBack}
          />
        ) : null}
      </div>
    </div>
  )
}
