'use client'

import { hasSaleItem, PAYMENT_METHODS, type Order, type PaymentMethod } from '@/domain'
import {
  closeOrderFormAction,
  undoCloseOrderFormAction,
} from '@/features/orders/adapters/close.actions'
import { PAYMENT_LABEL } from '@/features/orders/core/order-detail-format'
import type { OrgMember } from '@/shared/org/membership'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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

export function OrderClosePanel({
  order,
  memberByUserId,
  paymentMethod,
  disabled,
  onDone,
  leading,
}: {
  order: Order
  memberByUserId: Record<string, OrgMember>
  paymentMethod: PaymentMethod | ''
  disabled: boolean
  onDone: () => void
  leading?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [state, formAction, pending] = useActionState(closeOrderFormAction, { ok: false })
  const sale = hasSaleItem(order.items)
  let paymentSummary = 'Consumo do plano'
  if (sale) paymentSummary = paymentMethod ? PAYMENT_LABEL[paymentMethod] : '—'
  const needsPayment = sale && !paymentMethod

  useEffect(() => {
    if (state.ok) {
      setOpen(false)
      toast.success('Venda fechada')
      onDone()
    }
  }, [state.ok, onDone])

  return (
    <>
      <DialogFooter className="sm:justify-between">
        <div className="flex items-center gap-2">{leading}</div>
        <Button type="button" disabled={disabled || needsPayment} onClick={() => setOpen(true)}>
          Fechar venda
        </Button>
      </DialogFooter>

      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar fechamento</DialogTitle>
            <DialogDescription>
              {sale
                ? 'Revise antes de fechar — gera comissões e registro de venda no caixa.'
                : 'Revise antes de fechar — consumo do plano, sem cobrança nem comissão.'}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-60 overflow-auto">
            <List
              items={order.items}
              getKey={(item) => item.id}
              renderItem={(item) => ({
                title: item.name,
                description: memberByUserId[item.attributedUserId]?.name ?? '—',
                trailing: `${item.quantity} × ${formatBRLFromCents(item.unitPriceCents)}`,
              })}
            />
          </div>

          <dl className="text-ui grid gap-1">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Forma de pagamento</dt>
              <dd className="font-medium">{paymentSummary}</dd>
            </div>
            <div className="text-body flex justify-between font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatBRLFromCents(order.totalCents)}</dd>
            </div>
          </dl>

          {state.error ? (
            <p className="text-destructive text-ui" role="alert">
              {state.error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancelar
            </Button>
            <form action={formAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="paymentMethod" value={paymentMethod} />
              <Button type="submit" pending={pending} pendingLabel="Fechando…">
                Confirmar fechamento
              </Button>
            </form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
