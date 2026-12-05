'use client'

import {
  hasSaleItem,
  isOrderEditable,
  type CatalogProductItem,
  type CatalogServiceItem,
  type Commission,
  type Customer,
  type Order,
  type OrderCoverage,
  type OrderStatus,
  type PaymentMethod,
} from '@/domain'
import {
  removeItemFromOrder,
  updateItemAttribution,
  updateItemCoverage,
} from '@/features/orders/adapters/orders.actions'
import { buildCatalogOptions, statusLine } from '@/features/orders/core/order-detail-format'
import type { OrgMember } from '@/shared/org/membership'
import { Badge, Button, Dialog, DialogFooter, SheetDialogContent, Typography } from '@cbrl/design'
import { CalendarDays, ShoppingBag } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'
import { OrderAddItemForm } from './OrderAddItemForm'
import { CancelOrderAction } from './OrderCancelAction'
import {
  closeReviewDescription,
  OrderClosePanel,
  PaymentMethodField,
  UndoClosePanel,
} from './OrderClosePanel'
import { OrderCommissionsTable } from './OrderCommissionsTable'
import { OrderCustomerSelector } from './OrderCustomerSelector'
import { OrderItemRow } from './OrderItemRow'
import { OrderSummary } from './OrderSummary'

export type OrderDetailProps = {
  order: Order
  customer: Customer | null
  services: CatalogServiceItem[]
  products: CatalogProductItem[]
  members: OrgMember[]
  currentUserId: string
  commissions: Commission[]
  subscriptionCoverage: { remaining: number | null } | null
  canCancel: boolean
  canCharge: boolean
  customers: Customer[]
  canRegisterCustomer: boolean
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  open: 'Aberta',
  closed: 'Fechada',
  cancelled: 'Cancelada',
}

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>['variant']>

export const ORDER_STATUS_TONE: Record<OrderStatus, BadgeVariant> = {
  open: 'success',
  closed: 'secondary',
  cancelled: 'destructive',
}

function Section({
  title,
  aside,
  children,
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Typography variant="section" as="h3">
          {title}
        </Typography>
        {aside}
      </div>
      {children}
    </section>
  )
}

function ReadonlyFooter({
  order,
  canCancel,
  onDone,
  onClose,
}: {
  order: Order
  canCancel: boolean
  onDone: () => void
  onClose: () => void
}) {
  return (
    <DialogFooter>
      {order.status === 'closed' && canCancel ? (
        <UndoClosePanel orderId={order.id} closedAt={order.closedAt} onDone={onDone} />
      ) : null}
      <Button type="button" variant="outline" className="max-md:hidden" onClick={onClose}>
        Fechar
      </Button>
    </DialogFooter>
  )
}

function OrderStatusRow({ order }: { order: Order }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Badge>
      {order.appointmentId ? (
        <Button asChild variant="ghost" size="xs">
          <Link href="/agenda">
            <CalendarDays aria-hidden="true" />
            Agendamento vinculado
          </Link>
        </Button>
      ) : null}
    </div>
  )
}

function ItemsSection({
  order,
  members,
  memberByUserId,
  editable,
  pending,
  subscriptionCoverage,
  onAction,
  addForm,
}: {
  order: Order
  members: OrgMember[]
  memberByUserId: Record<string, OrgMember>
  editable: boolean
  pending: boolean
  subscriptionCoverage: { remaining: number | null } | null
  onAction: (fn: () => Promise<{ ok: boolean; error?: string }>) => void
  addForm: ReactNode
}) {
  const itemCount = order.items.length
  return (
    <Section
      title="Itens"
      aside={
        itemCount > 0 ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {itemCount} {itemCount === 1 ? 'item' : 'itens'}
          </span>
        ) : null
      }
    >
      {itemCount > 0 ? (
        <ul className="divide-border border-border divide-y rounded-lg border">
          {order.items.map((item) => (
            <OrderItemRow
              key={item.id}
              item={item}
              members={members}
              memberByUserId={memberByUserId}
              editable={editable}
              pending={pending}
              subscriptionCoverage={subscriptionCoverage}
              onRemove={() => onAction(() => removeItemFromOrder(order.id, item.id))}
              onChangeAttribution={(userId) =>
                onAction(() => updateItemAttribution(order.id, item.id, userId))
              }
              onChangeCoverage={(coverage: OrderCoverage) =>
                onAction(() => updateItemCoverage(order.id, item.id, coverage))
              }
            />
          ))}
        </ul>
      ) : (
        <div className="border-border text-muted-foreground text-ui flex flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-6 text-center">
          <ShoppingBag className="size-5" aria-hidden="true" />
          Nenhum item ainda. Adicione serviços ou produtos abaixo.
        </div>
      )}
      {addForm}
    </Section>
  )
}

export function OrderDialog({ onClose, ...props }: OrderDetailProps & { onClose: () => void }) {
  const {
    order,
    customer,
    services,
    products,
    members,
    currentUserId,
    commissions,
    subscriptionCoverage,
    canCancel,
    canCharge,
    customers,
    canRegisterCustomer,
  } = props
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [confirmRequested, setConfirming] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('')
  const editable = isOrderEditable(order)
  const confirming = confirmRequested && editable

  useEffect(() => {
    if (!editable) setConfirming(false)
  }, [editable])
  const title = order.customerId ? (customer?.name ?? 'Cliente removido') : 'Venda avulsa'
  const itemCount = order.items.length

  const memberByUserId = useMemo(
    () => Object.fromEntries(members.map((m) => [m.userId, m])),
    [members],
  )
  const catalogOptions = useMemo(
    () => buildCatalogOptions(services, products),
    [services, products],
  )

  function handle<T extends { ok: boolean; error?: string }>(fn: () => Promise<T>) {
    startTransition(async () => {
      const res = await fn()
      if (!res.ok) {
        toast.error(res.error ?? 'Erro inesperado')
        return
      }
      router.refresh()
    })
  }

  const refresh = () => router.refresh()

  return (
    <Dialog open onOpenChange={(open) => !open && (confirming ? setConfirming(false) : onClose())}>
      <SheetDialogContent
        title={confirming ? 'Confirmar fechamento' : title}
        description={confirming ? closeReviewDescription(order) : statusLine(order)}
        className="sm:max-w-2xl"
      >
        {confirming ? null : (
          <div className="flex flex-col gap-6">
            <OrderStatusRow order={order} />

            <Section title="Cliente">
              <OrderCustomerSelector
                orderId={order.id}
                customer={customer}
                customerRemoved={order.customerId !== null && customer === null}
                customers={customers}
                canRegisterCustomer={canRegisterCustomer}
                editable={editable}
              />
            </Section>

            <ItemsSection
              order={order}
              members={members}
              memberByUserId={memberByUserId}
              editable={editable}
              pending={pending}
              subscriptionCoverage={subscriptionCoverage}
              onAction={handle}
              addForm={
                editable ? (
                  <OrderAddItemForm
                    orderId={order.id}
                    catalogOptions={catalogOptions}
                    members={members}
                    defaultUserId={currentUserId}
                    pending={pending}
                    onPending={startTransition}
                    onDone={refresh}
                  />
                ) : null
              }
            />

            <Section title="Resumo">
              <OrderSummary
                order={order}
                editable={editable}
                pending={pending}
                onPending={startTransition}
                onDone={refresh}
                paymentField={
                  hasSaleItem(order.items) ? (
                    <PaymentMethodField value={paymentMethod} onValueChange={setPaymentMethod} />
                  ) : (
                    <p className="text-muted-foreground text-ui self-end">
                      Venda 100% coberta pelo plano — fecha sem forma de pagamento.
                    </p>
                  )
                }
              />
            </Section>

            {commissions.length > 0 ? (
              <OrderCommissionsTable commissions={commissions} memberByUserId={memberByUserId} />
            ) : null}
          </div>
        )}

        {editable ? (
          <ChargeGate canCharge={canCharge}>
            <OrderClosePanel
              order={order}
              memberByUserId={memberByUserId}
              paymentMethod={paymentMethod}
              confirming={confirming}
              onConfirmingChange={setConfirming}
              disabled={itemCount === 0 || pending}
              onDone={refresh}
              leading={
                canCancel ? (
                  <CancelOrderAction orderId={order.id} disabled={pending} onCancelled={onClose} />
                ) : null
              }
            />
          </ChargeGate>
        ) : (
          <ReadonlyFooter order={order} canCancel={canCancel} onDone={refresh} onClose={onClose} />
        )}
      </SheetDialogContent>
    </Dialog>
  )
}

function ChargeGate({ canCharge, children }: { canCharge: boolean; children: React.ReactNode }) {
  if (canCharge) return children
  return (
    <p className="text-muted-foreground text-ui">
      Quem tem permissão para fechar vendas finaliza esta venda.
    </p>
  )
}
