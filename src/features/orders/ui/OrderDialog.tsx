'use client'

import {
  hasSaleItem,
  type CatalogProductItem,
  type CatalogServiceItem,
  type Commission,
  type Customer,
  type MemberServiceCommission,
  type Order,
  type OrderStatus,
  type PaymentMethod,
} from '@/domain'
import type { ScaleLabelLayout } from '@/domain/utils/scale-label'
import { ClosedOrderNfce, type ClosedOrderNfceData } from '@/features/fiscal/ui/OrderNfcePanel'
import type { GoogleReviewRequest } from '@/features/orders/core/google-review-request'
import { buildCatalogOptions, statusLine } from '@/features/orders/core/order-detail-format'
import {
  draftDiscountCents,
  draftHasSaleItem,
  draftTotals,
  type OrderDraft,
} from '@/features/orders/core/order-draft'
import { formatOrderNumber, sendDisabledReason } from '@/features/orders/core/quote'
import type { OrgMember } from '@/shared/org/membership'
import { Badge, Button, DialogFooter, FieldError } from '@cbrl/design'
import { CalendarDays, Star } from 'lucide-react'
import Link from 'next/link'
import { useId, useMemo, useState, useTransition, type ComponentProps, type ReactNode } from 'react'
import { DiscardChangesDialog } from './DiscardChangesDialog'
import { OrderAddItemForm } from './OrderAddItemForm'
import { CancelClosedSaleAction, CancelOrderAction } from './OrderCancelAction'
import {
  closeReviewDescription,
  OrderClosePanel,
  PaymentMethodField,
  UndoClosePanel,
} from './OrderClosePanel'
import { OrderCommissionsTable } from './OrderCommissionsTable'
import { OrderCustomerSelector } from './OrderCustomerSelector'
import { useOrderDialogClose, useOrderDialogFrame } from './OrderDialogFrame'
import { ItemsSection, Section } from './OrderItemsSection'
import { OrderSellerField } from './OrderSellerField'
import { OrderSummary } from './OrderSummary'
import { SalePrintAction } from './PrintSaleButton'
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
  memberCommissions: MemberServiceCommission[]
  subscriptionCoverage: { remaining: number | null } | null
  canCancel: boolean
  canCharge: boolean
  customers: Customer[]
  canRegisterCustomer: boolean
  nfce: ClosedOrderNfceData | null
  scaleLayout: ScaleLabelLayout
  googleReview: GoogleReviewRequest | null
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
  onCreated: (orderId: string, next: 'close' | 'print') => void
}

function OrderStatusRow({
  order,
  dirty,
  editable,
  googleReview,
  printButton,
}: {
  order: Order
  dirty: boolean
  editable: boolean
  googleReview: GoogleReviewRequest | null
  printButton: ReactNode
}) {
  const number = formatOrderNumber(order.number)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Badge>
      {number ? <span className="text-muted-foreground text-ui tabular-nums">{number}</span> : null}
      {editable && order.status === 'open' ? (
        <>
          <SendQuoteButton
            orderId={order.id}
            disabledReason={sendDisabledReason(dirty, hasSaleItem(order.items))}
          />
          {printButton}
        </>
      ) : null}
      {order.status === 'closed' && hasSaleItem(order.items) ? printButton : null}
      {order.status === 'closed' && googleReview ? (
        <Button asChild variant="outline" size="xs">
          <a
            href={googleReview.href}
            target="_blank"
            rel="noreferrer"
            title={
              googleReview.toCustomer
                ? 'Abre o WhatsApp do cliente com o link de avaliação'
                : 'Escolha o contato no WhatsApp para enviar o link de avaliação'
            }
          >
            <Star aria-hidden="true" />
            Pedir avaliação no Google
          </a>
        </Button>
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

function ReadonlyFooter({
  order,
  canCancel,
  hasNfce,
  onDone,
}: {
  order: Order
  canCancel: boolean
  hasNfce: boolean
  onDone: () => void
}) {
  return (
    <DialogFooter>
      {order.status === 'closed' && canCancel ? (
        <>
          <CancelClosedSaleAction orderId={order.id} hasNfce={hasNfce} onCancelled={onDone} />
          {hasNfce ? null : <UndoClosePanel orderId={order.id} onDone={onDone} />}
        </>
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
  hasNfce,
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
  hasNfce: boolean
  memberByUserId: Record<string, OrgMember>
  paymentMethod: PaymentMethod | ''
  close: () => void
  onStartClosing: () => void
  onConfirmRequestedChange: (confirm: boolean) => void
  onRefresh: () => void
}) {
  if (!editable) {
    return order ? (
      <ReadonlyFooter order={order} canCancel={canCancel} hasNfce={hasNfce} onDone={onRefresh} />
    ) : null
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
  onCreated,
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

  const { onDone, onStartClosing, onPrint } = useOrderSave({
    order,
    changes,
    dirty,
    startSaving,
    setError,
    close,
    onConfirmRequestedChange,
    onCreated,
  })

  const printButton = (
    <SalePrintAction
      draft={draft}
      draftValid={draftValid}
      editable={editable}
      saving={saving}
      onPrint={onPrint}
    />
  )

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
        <div className="flex min-w-0 flex-col gap-6">
          {order ? (
            <OrderStatusRow
              order={order}
              dirty={dirty}
              editable={editable}
              googleReview={props.googleReview}
              printButton={printButton}
            />
          ) : (
            <div className="flex">{printButton}</div>
          )}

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

          <OrderSellerField
            editable={editable}
            items={draft.items}
            sellerUserId={draft.sellerUserId}
            members={members}
            serviceMembers={props.serviceMembers}
            catalogKinds={catalogOptions.map((o) => o.kind)}
            onChange={edit.setSeller}
          />

          <ItemsSection
            items={draft.items}
            memberByUserId={memberByUserId}
            editable={editable}
            subscriptionCoverage={planCoverage}
            memberCommissions={props.memberCommissions}
            commissions={commissions}
            notices={notices}
            onChange={edit.changeItem}
            onRemove={edit.removeItem}
            addForm={
              editable ? (
                <OrderAddItemForm
                  catalogOptions={catalogOptions}
                  canAddService={props.serviceMembers.length > 0}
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
        hasNfce={props.nfce?.documents.some((d) => d.status === 'authorized') ?? false}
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
