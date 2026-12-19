'use client'

import {
  formatQuantityWithUnit,
  hasSaleItem,
  measureUnitOf,
  PAYMENT_METHODS,
  type Order,
  type PaymentMethod,
} from '@/domain'
import {
  closeOrderFormAction,
  undoCloseOrderFormAction,
} from '@/features/orders/adapters/close.actions'
import { PAYMENT_LABEL } from '@/features/orders/core/order-detail-format'
import {
  draftHasSaleItem,
  draftPricePending,
  type OrderDraft,
} from '@/features/orders/core/order-draft'
import {
  PAYMENT_PROBLEM_MESSAGE,
  paymentProblem,
  rowsToPayments,
  type PaymentRow,
} from '@/features/orders/core/sale-payment'
import type { OrgMember } from '@/shared/org/membership'
import { formatBRLFromCents, maskBRLInput, parseBRLInput } from '@cbrl/br/money'
import {
  Button,
  DialogFooter,
  Field,
  FieldLabel,
  List,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { useActionState, useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  CashReceivedField,
  InvoiceNoteField,
  SplitPaymentEditor,
  StockWarning,
  useStockShortages,
} from './SalePaymentFields'

const UNDO_CLOSE_WINDOW_MS = 5 * 60 * 1000

export function PaymentMethodField({
  value,
  onValueChange,
}: {
  value: PaymentMethod | ''
  onValueChange: (method: PaymentMethod) => void
}) {
  return (
    <Field>
      <FieldLabel htmlFor="payment-method" required>
        Forma de pagamento
      </FieldLabel>
      <Select
        value={value}
        onValueChange={(next) => {
          const method = PAYMENT_METHODS.find((m) => m === next)
          if (method) onValueChange(method)
        }}
      >
        <SelectTrigger id="payment-method" className="w-full">
          <SelectValue placeholder="Selecione…" />
        </SelectTrigger>
        <SelectContent>
          {PAYMENT_METHODS.map((m) => (
            <SelectItem key={m} value={m}>
              {PAYMENT_LABEL[m]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

export function closeReviewDescription(order: Order): string {
  return hasSaleItem(order.items)
    ? 'Revise antes de fechar — gera comissões e registro de venda no caixa.'
    : 'Revise antes de fechar — consumo do plano, sem cobrança nem comissão.'
}

export function OrderClosePanel({
  order,
  draft,
  memberByUserId,
  paymentMethod,
  disabled,
  confirming,
  onStart,
  onCancelConfirm,
  onDone,
  leading,
  trailing,
}: {
  order: Order | null
  draft: OrderDraft
  memberByUserId: Record<string, OrgMember>
  paymentMethod: PaymentMethod | ''
  disabled: boolean
  confirming: boolean
  onStart: () => void
  onCancelConfirm: () => void
  onDone: () => void
  leading?: ReactNode
  trailing?: ReactNode
}) {
  const sale = draftHasSaleItem(draft)
  const needsPayment = sale && !paymentMethod

  if (!confirming || !order) {
    return (
      <DialogFooter className="sm:justify-between">
        <div className="flex items-center gap-2">{leading}</div>
        <div className="flex items-center gap-2">
          {trailing}
          <Button
            type="button"
            disabled={disabled || needsPayment || draftPricePending(draft)}
            onClick={onStart}
          >
            Fechar venda
          </Button>
        </div>
      </DialogFooter>
    )
  }

  return (
    <ConfirmClose
      order={order}
      sale={sale}
      memberByUserId={memberByUserId}
      paymentMethod={paymentMethod}
      onCancelConfirm={onCancelConfirm}
      onDone={onDone}
    />
  )
}

function ConfirmClose({
  order,
  sale,
  memberByUserId,
  paymentMethod,
  onCancelConfirm,
  onDone,
}: {
  order: Order
  sale: boolean
  memberByUserId: Record<string, OrgMember>
  paymentMethod: PaymentMethod | ''
  onCancelConfirm: () => void
  onDone: () => void
}) {
  const [state, formAction, pending] = useActionState(closeOrderFormAction, { ok: false })
  let paymentSummary = 'Consumo do plano'
  if (sale) paymentSummary = paymentMethod ? PAYMENT_LABEL[paymentMethod] : '—'
  const totalCents = order.totalCents
  const [rows, setRows] = useState<PaymentRow[]>([])
  const [received, setReceived] = useState('')
  const [note, setNote] = useState('')
  const shortages = useStockShortages(
    order.unitId,
    order.items
      .filter((item) => item.kind === 'product')
      .map((item) => ({ productId: item.refId, quantity: item.quantity })),
  )

  useEffect(() => {
    if (!paymentMethod) return
    setRows([{ method: paymentMethod, amount: maskBRLInput(String(totalCents)) }])
    setReceived('')
  }, [paymentMethod, totalCents])

  const payments = rowsToPayments(rows)
  const receivedCents = received.trim() === '' ? null : parseBRLInput(received)
  const problem = sale ? paymentProblem(totalCents, payments, receivedCents) : null
  const split = payments.length > 1

  useEffect(() => {
    if (state.ok) {
      toast.success('Venda fechada')
      onDone()
    }
  }, [state.ok, onDone])

  return (
    <>
      <div className="flex flex-col gap-4">
        <List
          items={order.items}
          getKey={(item) => item.id}
          renderItem={(item) => ({
            title: item.name,
            description: memberByUserId[item.attributedUserId]?.name ?? '—',
            trailing: `${formatQuantityWithUnit(item.quantity, measureUnitOf(item))} × ${formatBRLFromCents(item.unitPriceCents)}`,
          })}
        />
        <dl className="text-ui grid gap-1">
          {sale ? null : (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Forma de pagamento</dt>
              <dd className="font-medium">{paymentSummary}</dd>
            </div>
          )}
          <div className="text-body flex justify-between font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatBRLFromCents(order.totalCents)}</dd>
          </div>
        </dl>
        {sale ? (
          <div className="flex flex-col gap-3">
            <SplitPaymentEditor
              totalCents={totalCents}
              rows={rows}
              disabled={pending}
              onRows={setRows}
            />
            <CashReceivedField
              rows={rows}
              received={received}
              disabled={pending}
              onReceived={setReceived}
            />
            {problem && problem !== 'short' && problem !== 'over' ? (
              <p className="text-destructive text-sm">{PAYMENT_PROBLEM_MESSAGE[problem]}</p>
            ) : null}
          </div>
        ) : null}
        <InvoiceNoteField value={note} disabled={pending} onChange={setNote} />
        <StockWarning shortages={shortages} />
        {state.error ? (
          <p className="text-destructive text-ui" role="alert">
            {state.error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancelConfirm} disabled={pending}>
          Cancelar
        </Button>
        <form action={formAction}>
          <input type="hidden" name="orderId" value={order.id} />
          <input type="hidden" name="paymentMethod" value={payments[0]?.method ?? paymentMethod} />
          {split ? <input type="hidden" name="payments" value={JSON.stringify(payments)} /> : null}
          {receivedCents !== null ? (
            <input type="hidden" name="cashReceivedCents" value={String(receivedCents)} />
          ) : null}
          <input type="hidden" name="invoiceNote" value={note} />
          <Button
            type="submit"
            pending={pending}
            pendingLabel="Fechando…"
            disabled={problem !== null}
          >
            Confirmar fechamento
          </Button>
        </form>
      </DialogFooter>
    </>
  )
}

export function UndoClosePanel({
  orderId,
  closedAt,
  onDone,
}: {
  orderId: string
  closedAt: string | null
  onDone: () => void
}) {
  const [state, formAction, pending] = useActionState(undoCloseOrderFormAction, { ok: false })

  useEffect(() => {
    if (state.ok) {
      toast.success('Fechamento desfeito')
      onDone()
    } else if (state.error) {
      toast.error(state.error)
    }
  }, [state, onDone])

  const closedAtMs = closedAt ? Date.parse(closedAt) : Number.NaN
  if (Number.isNaN(closedAtMs) || Date.now() - closedAtMs > UNDO_CLOSE_WINDOW_MS) {
    return null
  }

  return (
    <form action={formAction}>
      <input type="hidden" name="orderId" value={orderId} />
      <Button type="submit" variant="outline" pending={pending} pendingLabel="Desfazendo…">
        Desfazer fechamento
      </Button>
    </form>
  )
}
