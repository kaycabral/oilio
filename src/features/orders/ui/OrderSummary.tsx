'use client'

import { type Order } from '@/domain'
import { updateOrderMeta } from '@/features/orders/adapters/orders.actions'
import { PAYMENT_LABEL } from '@/features/orders/core/order-detail-format'
import { formatAmountFromCents, formatBRLFromCents } from '@cbrl/br/money'
import {
  Field,
  FieldError,
  FieldLabel,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@cbrl/design'
import { useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'

function DiscountField({
  orderId,
  discountCents,
  pending,
  onPending,
  onDone,
}: {
  orderId: string
  discountCents: number
  pending: boolean
  onPending: (cb: () => void | Promise<void>) => void
  onDone: () => void
}) {
  const saved = formatAmountFromCents(discountCents)
  const [error, setError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  function onSubmit(formData: FormData) {
    if (pending) return
    if (formData.get('discount') === saved) return
    setError(null)
    onPending(async () => {
      const res = await updateOrderMeta(orderId, formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success('Desconto aplicado')
      onDone()
    })
  }

  return (
    <form ref={formRef} action={onSubmit}>
      <Field>
        <FieldLabel htmlFor="order-discount">Desconto</FieldLabel>
        <InputGroup>
          <InputGroupAddon>R$</InputGroupAddon>
          <InputGroupInput
            key={saved}
            id="order-discount"
            name="discount"
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={saved}
            disabled={pending}
            onBlur={() => formRef.current?.requestSubmit()}
          />
        </InputGroup>
        {error ? <FieldError>{error}</FieldError> : null}
      </Field>
    </form>
  )
}

export function OrderSummary({
  order,
  editable,
  pending,
  onPending,
  onDone,
  paymentField,
}: {
  order: Order
  editable: boolean
  pending: boolean
  onPending: (cb: () => void | Promise<void>) => void
  onDone: () => void
  paymentField?: ReactNode
}) {
  return (
    <div className="border-border flex flex-col gap-4 rounded-lg border p-4">
      {editable ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <DiscountField
            orderId={order.id}
            discountCents={order.discountCents}
            pending={pending}
            onPending={onPending}
            onDone={onDone}
          />
          {paymentField}
        </div>
      ) : null}
      <dl className="text-ui grid gap-1">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="tabular-nums">{formatBRLFromCents(order.subtotalCents)}</dd>
        </div>
        {order.discountCents > 0 ? (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Desconto</dt>
            <dd className="text-destructive tabular-nums">
              - {formatBRLFromCents(order.discountCents)}
            </dd>
          </div>
        ) : null}
        {!editable && order.paymentMethod ? (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Pagamento</dt>
            <dd>{PAYMENT_LABEL[order.paymentMethod]}</dd>
          </div>
        ) : null}
        <div className="border-border text-body mt-1 flex justify-between border-t pt-2 font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatBRLFromCents(order.totalCents)}</dd>
        </div>
      </dl>
    </div>
  )
}
