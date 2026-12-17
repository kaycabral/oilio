'use client'

import {
  hasSaleItem,
  type CatalogProductItem,
  type CatalogServiceItem,
  type Commission,
  type Customer,
  type Order,
  type OrderStatus,
  type PaymentMethod,
} from '@/domain'
import type { ScaleLabelLayout } from '@/domain/utils/scale-label'
import { ClosedOrderNfce, type ClosedOrderNfceData } from '@/features/fiscal/ui/OrderNfcePanel'
import { buildCatalogOptions, statusLine } from '@/features/orders/core/order-detail-format'
import {
  draftDiscountCents,
  draftHasSaleItem,
  draftTotals,
  type DraftItem,
  type OrderDraft,
} from '@/features/orders/core/order-draft'
import { formatOrderNumber, quoteSentLabel, sendDisabledReason } from '@/features/orders/core/quote'
import type { OrgMember } from '@/shared/org/membership'
import { Badge, Button, DialogFooter, FieldError, Typography } from '@cbrl/design'
import { CalendarDays, ShoppingBag } from 'lucide-react'
import Link from 'next/link'
import { useId, useMemo, useState, useTransition, type ComponentProps, type ReactNode } from 'react'
import { DiscardChangesDialog } from './DiscardChangesDialog'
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
import { SendQuoteButton } from './SendQuoteButton'
import { useOrderDraft } from './use-order-draft'
import { useOrderSave } from './use-order-save'

export type OrderDetailProps = {
  order: Order | null
  customer: Customer | null
  services: CatalogServiceItem[]
  products: CatalogProductItem[]
  members: OrgMember[]
  serviceMembers: OrgMember[]
  currentUserId: string
  commissions: Commission[]
  subscriptionCoverage: { remaining: number | null } | null
  canCancel: boolean
  canCharge: boolean
  customers: Customer[]
  canRegisterCustomer: boolean
  nfce: ClosedOrderNfceData | null
  scaleLayout: ScaleLabelLayout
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

function OrderStatusRow({
  order,
  dirty,
  editable,
}: {
  order: Order
  dirty: boolean
  editable: boolean
}) {
  const number = formatOrderNumber(order.number)
  const sent = order.status === 'open' ? quoteSentLabel(order.sentAt) : null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Badge>
      {number ? <span className="text-muted-foreground text-ui tabular-nums">{number}</span> : null}
      {sent ? <span className="text-muted-foreground text-ui">· {sent}</span> : null}
      {editable && order.status === 'open' ? (
        <SendQuoteButton
          orderId={order.id}
          disabledReason={sendDisabledReason(dirty, hasSaleItem(order.items))}
        />
      ) : null}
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
  serviceMembers,
  memberByUserId,
  editable,
  subscriptionCoverage,
  notices,
  onChange,
  onRemove,
  addForm,
}: {
  items: DraftItem[]
  members: OrgMember[]
  serviceMembers: OrgMember[]
  memberByUserId: Record<string, OrgMember>
  editable: boolean
  subscriptionCoverage: { remaining: number | null } | null
  notices: string[]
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
              members={item.kind === 'service' ? serviceMembers : members}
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
      {notices.length > 0 ? (
        <ul className="text-muted-foreground text-ui flex flex-col gap-1" aria-live="polite">
          {notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      ) : null}
      {addForm}
    </Section>
  )
}

function ReadonlyFooter({
  order,
  canCancel,
  onDone,
}: {
  order: Order
  canCancel: boolean
  onDone: () => void
}) {
  return (
    <DialogFooter>
      {order.status === 'closed' && canCancel ? (
        <UndoClosePanel orderId={order.id} closedAt={order.closedAt} onDone={onDone} />
      ) : null}
    </DialogFooter>
  )
}

function dialogHeading(
  order: Order | null,
  savedCustomer: OrderDetailProps['customer'],
  draftCustomer: OrderDraft['customer'],
  confirming: boolean,
): { title: string; description?: string } {
  const customerRemoved =
    order?.customerId != null && savedCustomer === null && draftCustomer.mode === 'none'
  if (confirming && order) {
    return { title: 'Confirmar fechamento', description: closeReviewDescription(order) }
  }
  let title = 'Venda avulsa'
  if (draftCustomer.mode !== 'none' && draftCustomer.name.trim()) title = draftCustomer.name
  else if (customerRemoved) title = 'Cliente removido'
  return {
    title,
    description: order ? statusLine(order) : undefined,
  }
}

function OrderDialogFooter({
  formId,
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
  formId: string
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
    return order ? <ReadonlyFooter order={order} canCancel={canCancel} onDone={onRefresh} /> : null
  }
  const leading =
    canCancel && order ? (
      <CancelOrderAction orderId={order.id} disabled={saving} onCancelled={close} />
    ) : null
  const save = (variant: 'default' | 'outline') => (
    <Button
      type="submit"
      form={formId}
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
  if (draft.items.length === 0 || draftHasSaleItem(draft)) {
    return <PaymentMethodField value={paymentMethod} onValueChange={onPaymentMethodChange} />
  }
  return (
    <p className="text-muted-foreground text-ui self-end">
      Venda 100% coberta pelo plano — fecha sem forma de pagamento.
    </p>
  )
}

function dismissHandler(
  confirming: boolean,
  dirty: boolean,
  onConfirmRequestedChange: (confirm: boolean) => void,
  askDiscard: (open: boolean) => void,
): (() => void) | undefined {
  if (confirming) return () => onConfirmRequestedChange(false)
  if (dirty) return () => askDiscard(true)
  return undefined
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
  const { order, customer, members, commissions, canCancel } = props
  const close = useOrderDialogClose()
  const formId = useId()
  const editable = order === null || order.status === 'open'
  const [saving, startSaving] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const { draft, localDraft, changes, dirty, planCoverage, notices, ...edit } = useOrderDraft(
    props,
    editable,
  )
  const confirming = confirmRequested && props.canCharge && editable && order !== null && !dirty

  const memberByUserId = useMemo(
    () => Object.fromEntries(members.map((m) => [m.userId, m])),
    [members],
  )
  const catalogOptions = useMemo(
    () => buildCatalogOptions(props.services, props.products),
    [props.services, props.products],
  )

  const { title, description } = dialogHeading(order, customer, localDraft.customer, confirming)
  const totals = draftTotals(draft)
  const discountCents = draftDiscountCents(draft.discount, draft.discountMode, totals.subtotalCents)
  const draftValid = discountCents !== null && discountCents <= totals.subtotalCents
  const canSubmit = editable && !saving && draftValid && dirty
  const [discardOpen, setDiscardOpen] = useState(false)

  useOrderDialogFrame({
    title,
    description,
    submit:
      editable && !confirming
        ? { label: 'Salvar', form: formId, disabled: !canSubmit, pending: saving }
        : undefined,
    onDismiss: dismissHandler(confirming, dirty, onConfirmRequestedChange, setDiscardOpen),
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
      <DiscardChangesDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        onDiscard={() => {
          setDiscardOpen(false)
          edit.reset()
          close()
        }}
      />
      <form
        id={formId}
        className="hidden"
        onSubmit={(e) => {
          e.preventDefault()
          onDone()
        }}
      />
      {confirming ? null : (
        <div className="flex flex-col gap-6">
          {order ? <OrderStatusRow order={order} dirty={dirty} editable={editable} /> : null}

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
            serviceMembers={props.serviceMembers}
            memberByUserId={memberByUserId}
            editable={editable}
            subscriptionCoverage={planCoverage}
            notices={notices}
            onChange={edit.changeItem}
            onRemove={edit.removeItem}
            addForm={
              editable ? (
                <OrderAddItemForm
                  catalogOptions={catalogOptions}
                  members={members}
                  serviceMembers={props.serviceMembers}
                  defaultUserId={props.currentUserId}
                  onAdd={edit.addItem}
                  scaleLayout={props.scaleLayout}
                />
              ) : null
            }
          />

          <Section title="Resumo">
            <OrderSummary
              draft={draft}
              editable={editable}
              onDiscountChange={edit.setDiscount}
              onDiscountModeChange={edit.setDiscountMode}
              paymentField={
                <PaymentOrCoverage
                  draft={draft}
                  paymentMethod={paymentMethod}
                  onPaymentMethodChange={onPaymentMethodChange}
                />
              }
            />
          </Section>

          <ClosedOrderNfce order={order} nfce={props.nfce} canCharge={props.canCharge} />

          {commissions.length > 0 ? (
            <OrderCommissionsTable commissions={commissions} memberByUserId={memberByUserId} />
          ) : null}

          {error ? <FieldError>{error}</FieldError> : null}
        </div>
      )}

      <OrderDialogFooter
        formId={formId}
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
