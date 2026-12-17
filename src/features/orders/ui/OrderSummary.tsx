'use client'

import { formatPercent, parsePercentInput, type DiscountMode } from '@/domain'
import {
  draftDiscountCents,
  draftTotals,
  type OrderDraft,
} from '@/features/orders/core/order-draft'
import { formatBRLFromCents, maskBRLInput } from '@cbrl/br/money'
import {
  Field,
  FieldError,
  FieldLabel,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  SegmentedControl,
  SegmentedControlItem,
} from '@cbrl/design'
import { type ReactNode } from 'react'

function discountError(draft: OrderDraft, subtotalCents: number): string | null {
  const cents = draftDiscountCents(draft.discount, draft.discountMode, subtotalCents)
  if (cents === null) {
    return draft.discountMode === 'percent'
      ? 'Percentual inválido (de 0 a 100)'
      : 'Desconto inválido'
  }
  if (cents > subtotalCents) return 'Desconto não pode ser maior que o subtotal da venda'
  return null
}

function discountLabel(draft: OrderDraft): string {
  if (draft.discountMode !== 'percent') return 'Desconto'
  const percent = parsePercentInput(draft.discount)
  return percent === null ? 'Desconto' : `Desconto (${formatPercent(percent)}%)`
}

export function OrderSummary({
  draft,
  editable,
  onDiscountChange,
  onDiscountModeChange,
  paymentField,
}: {
  draft: OrderDraft
  editable: boolean
  onDiscountChange: (discount: string) => void
  onDiscountModeChange?: (mode: DiscountMode) => void
  paymentField?: ReactNode
}) {
  const totals = draftTotals(draft)
  const error = editable ? discountError(draft, totals.subtotalCents) : null
  const isPercent = draft.discountMode === 'percent'

  return (
    <div className="border-border flex flex-col gap-4 rounded-lg border p-4">
      {editable ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="order-discount">Desconto</FieldLabel>
              {onDiscountModeChange ? (
                <SegmentedControl
                  role="radiogroup"
                  aria-label="Tipo de desconto"
                  value={draft.discountMode}
                  onValueChange={(v) => {
                    if (v === 'amount' || v === 'percent') onDiscountModeChange(v)
                  }}
                >
                  <SegmentedControlItem value="amount">R$</SegmentedControlItem>
                  <SegmentedControlItem value="percent">%</SegmentedControlItem>
                </SegmentedControl>
              ) : null}
            </div>
            <InputGroup>
              {isPercent ? null : <InputGroupAddon>R$</InputGroupAddon>}
              <InputGroupInput
                autoComplete="off"
                id="order-discount"
                name="discount"
                inputMode="decimal"
                placeholder={isPercent ? '0' : '0,00'}
                value={draft.discount}
                aria-invalid={error !== null}
                onChange={(e) =>
                  onDiscountChange(isPercent ? e.target.value : maskBRLInput(e.target.value))
                }
              />
              {isPercent ? <InputGroupAddon align="inline-end">%</InputGroupAddon> : null}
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
            <dt className="text-muted-foreground">{discountLabel(draft)}</dt>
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
