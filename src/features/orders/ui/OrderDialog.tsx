'use client'

import {
  type CatalogProductItem,
  type CatalogServiceItem,
  type Commission,
  type Customer,
  type Order,
  type OrderStatus,
  type PaymentMethod,
} from '@/domain'
import { buildCatalogOptions, statusLine } from '@/features/orders/core/order-detail-format'
import {
  discountCentsOf,
  draftChanges,
  draftHasSaleItem,
  draftTotals,
  hasDraftChanges,
  initialDraft,
  type DraftItem,
  type OrderDraft,
} from '@/features/orders/core/order-draft'
import type { OrgMember } from '@/shared/org/membership'
import { Badge, Button, DialogFooter, FieldError, Typography } from '@cbrl/design'
import { CalendarDays, ShoppingBag } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState, useTransition, type ComponentProps, type ReactNode } from 'react'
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
import { useOrderDialogClose, useOrderDialogFrame } from './OrderDialogFrame'
import { OrderItemRow } from './OrderItemRow'
import { OrderSummary } from './OrderSummary'
import { useOrderSave } from './use-order-save'

export type OrderDetailProps = {
  order: Order | null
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

const FORM_ID = 'order-dialog-form'

export type OrderDialogHandlers = {
  confirmRequested: boolean
  onConfirmRequestedChange: (confirm: boolean) => void
  paymentMethod: PaymentMethod | ''
  onPaymentMethodChange: (method: PaymentMethod) => void
  onRefresh: () => void
  onCreatedForClosing: (orderId: string) => void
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
  items,
  members,
  memberByUserId,
  editable,
  subscriptionCoverage,
  onChange,
  onRemove,
  addForm,
}: {
  items: DraftItem[]
  members: OrgMember[]
  memberByUserId: Record<string, OrgMember>
  editable: boolean
  subscriptionCoverage: { remaining: number | null } | null
  onChange: (key: string, patch: Partial<DraftItem>) => void
  onRemove: (key: string) => void
  addForm: ReactNode
}) {
  return (
    <Section
      title="Itens"
      aside={
        items.length > 0 ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {items.length} {items.length === 1 ? 'item' : 'itens'}
          </span>
        ) : null
      }
    >
      {items.length > 0 ? (
        <ul className="divide-border border-border divide-y rounded-lg border">
          {items.map((item) => (
            <OrderItemRow
              key={item.key}
              item={item}
              members={members}
              memberByUserId={memberByUserId}
              editable={editable}
              subscriptionCoverage={subscriptionCoverage}
              onRemove={() => onRemove(item.key)}
              onChange={(patch) => onChange(item.key, patch)}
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

function useOrderDraft(props: OrderDetailProps) {
  const original = useMemo(
    () => initialDraft(props.order, props.customer),
    [props.order, props.customer],
  )
  const [draft, setDraft] = useState<OrderDraft>(original)
  const changes = useMemo(() => draftChanges(original, draft), [original, draft])
  return {
    draft,
    changes,
    dirty: hasDraftChanges(changes),
    setCustomer: (customer: OrderDraft['customer']) => setDraft((d) => ({ ...d, customer })),
    setDiscount: (discount: string) => setDraft((d) => ({ ...d, discount })),
    addItem: (item: DraftItem) => setDraft((d) => ({ ...d, items: [...d.items, item] })),
    removeItem: (key: string) =>
      setDraft((d) => ({ ...d, items: d.items.filter((i) => i.key !== key) })),
    changeItem: (key: string, patch: Partial<DraftItem>) =>
      setDraft((d) => ({
        ...d,
        items: d.items.map((i) => (i.key === key ? { ...i, ...patch } : i)),
      })),
  }
}

function dialogHeading(
  order: Order | null,
  customer: OrderDetailProps['customer'],
  confirming: boolean,
): { title: string; description: string } {
  if (confirming && order) {
    return { title: 'Confirmar fechamento', description: closeReviewDescription(order) }
  }
  if (!order) return { title: 'Nova venda', description: 'Adicione cliente e itens e salve.' }
  const title = order.customerId ? (customer?.name ?? 'Cliente removido') : 'Venda avulsa'
  return { title, description: statusLine(order) }
}

function OrderDialogFooter({
  order,
  draft,
  editable,
  confirming,
  saving,
  draftValid,
  canSubmit,
  canCancel,
  canCharge,
  memberByUserId,
  paymentMethod,
  close,
  onStartClosing,
  onConfirmRequestedChange,
  onRefresh,
}: {
  order: Order | null
  draft: OrderDraft
  editable: boolean
  confirming: boolean
  saving: boolean
  draftValid: boolean
  canSubmit: boolean
  canCancel: boolean
  canCharge: boolean
  memberByUserId: Record<string, OrgMember>
  paymentMethod: PaymentMethod | ''
  close: () => void
  onStartClosing: () => void
  onConfirmRequestedChange: (confirm: boolean) => void
  onRefresh: () => void
}) {
  if (!editable) {
    return order ? (
      <ReadonlyFooter order={order} canCancel={canCancel} onDone={onRefresh} onClose={close} />
    ) : null
  }
  const leading =
    canCancel && order ? (
      <CancelOrderAction orderId={order.id} disabled={saving} onCancelled={close} />
    ) : null
  const save = (variant: 'default' | 'outline') => (
    <Button
      type="submit"
      form={FORM_ID}
      variant={variant}
      className="max-md:hidden"
      disabled={!canSubmit}
      pending={saving}
      pendingLabel="Salvando…"
    >
      Salvar
    </Button>
  )
  if (!canCharge) {
    return (
      <DialogFooter className="items-center">
        {leading}
        <p className="text-muted-foreground text-ui sm:mr-auto">
          Quem tem permissão para fechar vendas finaliza esta venda.
        </p>
        {save('default')}
      </DialogFooter>
    )
  }
  return (
    <OrderClosePanel
      order={order}
      draft={draft}
      memberByUserId={memberByUserId}
      paymentMethod={paymentMethod}
      confirming={confirming}
      onStart={onStartClosing}
      onCancelConfirm={() => onConfirmRequestedChange(false)}
      disabled={draft.items.length === 0 || saving || !draftValid}
      onDone={() => {
        onConfirmRequestedChange(false)
        onRefresh()
      }}
      leading={leading}
      trailing={save('outline')}
    />
  )
}

function PaymentOrCoverage({
  draft,
  paymentMethod,
  onPaymentMethodChange,
}: {
  draft: OrderDraft
  paymentMethod: PaymentMethod | ''
  onPaymentMethodChange: (method: PaymentMethod) => void
}) {
  if (draftHasSaleItem(draft)) {
    return <PaymentMethodField value={paymentMethod} onValueChange={onPaymentMethodChange} />
  }
  return (
    <p className="text-muted-foreground text-ui self-end">
      Venda 100% coberta pelo plano — fecha sem forma de pagamento.
    </p>
  )
}

export function OrderDialog({
  confirmRequested,
  onConfirmRequestedChange,
  paymentMethod,
  onPaymentMethodChange,
  onRefresh,
  onCreatedForClosing,
  ...props
}: OrderDetailProps & OrderDialogHandlers) {
  const { order, customer, members, commissions, subscriptionCoverage, canCancel } = props
  const close = useOrderDialogClose()
  const [saving, startSaving] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const { draft, changes, dirty, ...edit } = useOrderDraft(props)
  const editable = order === null || order.status === 'open'
  const confirming = confirmRequested && props.canCharge && editable && order !== null && !dirty

  const memberByUserId = useMemo(
    () => Object.fromEntries(members.map((m) => [m.userId, m])),
    [members],
  )
  const catalogOptions = useMemo(
    () => buildCatalogOptions(props.services, props.products),
    [props.services, props.products],
  )

  const { title, description } = dialogHeading(order, customer, confirming)
  const totals = draftTotals(draft)
  const discountCents = discountCentsOf(draft.discount)
  const draftValid = discountCents !== null && discountCents <= totals.subtotalCents
  const canSubmit = editable && !saving && draftValid && (dirty || order !== null)

  useOrderDialogFrame({
    title,
    description,
    submit:
      editable && !confirming
        ? { label: 'Salvar', form: FORM_ID, disabled: !canSubmit, pending: saving }
        : undefined,
    onDismiss: confirming ? () => onConfirmRequestedChange(false) : undefined,
  })

  const { onDone, onStartClosing } = useOrderSave({
    order,
    changes,
    dirty,
    startSaving,
    setError,
    close,
    onConfirmRequestedChange,
    onCreatedForClosing,
  })

  return (
    <>
      <form
        id={FORM_ID}
        className="hidden"
        onSubmit={(e) => {
          e.preventDefault()
          onDone()
        }}
      />
      {confirming ? null : (
        <div className="flex flex-col gap-6">
          {order ? <OrderStatusRow order={order} /> : null}

          <Section title="Cliente">
            <OrderCustomerSelector
              value={draft.customer}
              customerRemoved={order?.customerId != null && customer === null}
              customers={props.customers}
              canRegisterCustomer={props.canRegisterCustomer}
              editable={editable}
              onChange={edit.setCustomer}
            />
          </Section>

          <ItemsSection
            items={draft.items}
            members={members}
            memberByUserId={memberByUserId}
            editable={editable}
            subscriptionCoverage={subscriptionCoverage}
            onChange={edit.changeItem}
            onRemove={edit.removeItem}
            addForm={
              editable ? (
                <OrderAddItemForm
                  catalogOptions={catalogOptions}
                  members={members}
                  defaultUserId={props.currentUserId}
                  onAdd={edit.addItem}
                />
              ) : null
            }
          />

          <Section title="Resumo">
            <OrderSummary
              draft={draft}
              editable={editable}
              onDiscountChange={edit.setDiscount}
              paymentField={
                <PaymentOrCoverage
                  draft={draft}
                  paymentMethod={paymentMethod}
                  onPaymentMethodChange={onPaymentMethodChange}
                />
              }
            />
          </Section>

          {commissions.length > 0 ? (
            <OrderCommissionsTable commissions={commissions} memberByUserId={memberByUserId} />
          ) : null}

          {error ? <FieldError>{error}</FieldError> : null}
        </div>
      )}

      <OrderDialogFooter
        order={order}
        draft={draft}
        editable={editable}
        confirming={confirming}
        saving={saving}
        draftValid={draftValid}
        canSubmit={canSubmit}
        canCancel={canCancel}
        canCharge={props.canCharge}
        memberByUserId={memberByUserId}
        paymentMethod={paymentMethod}
        close={close}
        onStartClosing={onStartClosing}
        onConfirmRequestedChange={onConfirmRequestedChange}
        onRefresh={onRefresh}
      />
    </>
  )
}
