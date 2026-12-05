'use client'

import { discountCentsOf, draftTotals, type OrderDraft } from '@/features/orders/core/order-draft'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Field,
  FieldError,
  FieldLabel,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@cbrl/design'
import { type ReactNode } from 'react'

function discountError(draft: OrderDraft, subtotalCents: number): string | null {
  const cents = discountCentsOf(draft.discount)
  if (cents === null) return 'Desconto inválido'
  if (cents > subtotalCents) return 'Desconto não pode ser maior que o subtotal da venda'
  return null
}

export function OrderSummary({
  draft,
  editable,
  onDiscountChange,
  paymentField,
}: {
  draft: OrderDraft
  editable: boolean
  onDiscountChange: (discount: string) => void
  paymentField?: ReactNode
}) {
  const totals = draftTotals(draft)
  const error = editable ? discountError(draft, totals.subtotalCents) : null

  return (
    <div className="border-border flex flex-col gap-4 rounded-lg border p-4">
      {editable ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="order-discount">Desconto</FieldLabel>
            <InputGroup>
              <InputGroupAddon>R$</InputGroupAddon>
              <InputGroupInput
                id="order-discount"
                name="discount"
                inputMode="decimal"
                placeholder="0,00"
                value={draft.discount}
                aria-invalid={error !== null}
                onChange={(e) => onDiscountChange(e.target.value)}
              />
            </InputGroup>
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
          {paymentField}
        </div>
      ) : null}
      <dl className="text-ui grid gap-1">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="tabular-nums">{formatBRLFromCents(totals.subtotalCents)}</dd>
        </div>
        {totals.discountCents > 0 ? (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Desconto</dt>
            <dd className="text-destructive tabular-nums">
              - {formatBRLFromCents(totals.discountCents)}
            </dd>
          </div>
        ) : null}
        <div className="border-border text-body mt-1 flex justify-between border-t pt-2 font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatBRLFromCents(totals.totalCents)}</dd>
        </div>
      </dl>
    </div>
  )
}
