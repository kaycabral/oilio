'use client'

import type { PaymentMethod } from '@/domain'
import { type PaymentRow } from '@/features/orders/core/sale-payment'
import {
  CashReceivedField,
  InvoiceNoteField,
  SplitPaymentEditor,
} from '@/features/orders/ui/SalePaymentFields'
import { cashSuggestionsCents, changeDueCents } from '@/features/pos/core/cart'
import { formatBRLFromCents, maskBRLInput, parseBRLInput } from '@cbrl/br/money'
import { Button, cn, Input, Kbd, Label, RadioCard, RadioCardGroup } from '@cbrl/design'
import {
  Banknote,
  CreditCard,
  NotebookPen,
  QrCode,
  Split,
  WalletCards,
  type LucideIcon,
} from 'lucide-react'
import { useId, useState } from 'react'

export const PAYMENT_OPTIONS: readonly {
  method: PaymentMethod
  label: string
  icon: LucideIcon
  key: string
}[] = [
  { method: 'cash', label: 'Dinheiro', icon: Banknote, key: 'F1' },
  { method: 'pix', label: 'PIX', icon: QrCode, key: 'F2' },
  { method: 'debit_card', label: 'Débito', icon: WalletCards, key: 'F3' },
  { method: 'credit_card', label: 'Crédito', icon: CreditCard, key: 'F4' },
]

export function receivedCentsOf(raw: string): number | null {
  return raw.trim() === '' ? null : parseBRLInput(raw)
}

export function PosPayment({
  totalCents,
  method,
  received,
  disabled,
  onMethod,
  onReceived,
  onQuickPick,
  onSubmit,
  split,
  onSplit,
  note,
  onNote,
}: {
  totalCents: number
  method: PaymentMethod | null
  received: string
  disabled: boolean
  onMethod: (method: PaymentMethod) => void
  onReceived: (value: string) => void
  onQuickPick: () => void
  onSubmit: () => void
  split: PaymentRow[] | null
  onSplit: (rows: PaymentRow[] | null) => void
  note: string
  onNote: (value: string) => void
}) {
  const receivedId = useId()
  const methodId = useId()
  const [noteOpen, setNoteOpen] = useState(false)
  const extras = (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          aria-pressed={split !== null}
          onClick={() =>
            onSplit(
              split === null
                ? [{ method: method ?? 'pix', amount: maskBRLInput(String(totalCents)) }]
                : null,
            )
          }
        >
          <Split />
          {split === null ? 'Dividir pagamento' : 'Pagamento único'}
        </Button>
        {noteOpen || note !== '' ? null : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => setNoteOpen(true)}
          >
            <NotebookPen />
            Observação
          </Button>
        )}
      </div>
      {noteOpen || note !== '' ? (
        <InvoiceNoteField value={note} disabled={disabled} onChange={onNote} />
      ) : null}
    </div>
  )

  if (split !== null) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-muted-foreground text-sm font-medium">Pagamento dividido</span>
          <SplitPaymentEditor
            totalCents={totalCents}
            rows={split}
            disabled={disabled}
            onRows={onSplit}
          />
        </div>
        <div className="bg-muted/50 rounded-xl p-3 empty:hidden">
          <CashReceivedField
            rows={split}
            received={received}
            disabled={disabled}
            onReceived={onReceived}
          />
        </div>
        {extras}
      </div>
    )
  }
  const receivedCents = receivedCentsOf(received)
  const change = changeDueCents(totalCents, receivedCents)
  const short = receivedCents !== null && receivedCents < totalCents

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span id={methodId} className="text-muted-foreground text-sm font-medium">
          Forma de pagamento
        </span>
        <RadioCardGroup
          aria-labelledby={methodId}
          value={method ?? ''}
          disabled={disabled}
          onValueChange={(value) => {
            const option = PAYMENT_OPTIONS.find((o) => o.method === value)
            if (option) onMethod(option.method)
          }}
          className="grid grid-cols-2 gap-2"
        >
          {PAYMENT_OPTIONS.map((option) => {
            const Icon = option.icon
            return (
              <RadioCard
                key={option.method}
                value={option.method}
                icon={<Icon aria-hidden="true" />}
                title={option.label}
                description={<Kbd className="hidden lg:inline-flex">{option.key}</Kbd>}
              />
            )
          })}
        </RadioCardGroup>
      </div>

      {method === 'cash' ? (
        <div className="bg-muted/50 flex flex-col gap-3 rounded-xl p-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={receivedId}>Valor recebido</Label>
            <Input
              id={receivedId}
              inputMode="numeric"
              autoComplete="off"
              placeholder={formatBRLFromCents(totalCents)}
              value={received}
              disabled={disabled}
              aria-invalid={short || undefined}
              className="h-11 text-lg tabular-nums"
              onChange={(event) => onReceived(maskBRLInput(event.target.value))}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                onSubmit()
              }}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {cashSuggestionsCents(totalCents).map((cents) => (
              <Button
                key={cents}
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                className="tabular-nums"
                onClick={() => {
                  onReceived(maskBRLInput(String(cents)))
                  onQuickPick()
                }}
              >
                {cents === totalCents ? 'Exato' : formatBRLFromCents(cents)}
              </Button>
            ))}
          </div>
          <div className="flex items-baseline justify-between" aria-live="polite">
            <span className="text-muted-foreground text-sm">Troco</span>
            {short ? (
              <span className="text-destructive text-sm font-medium">
                Faltam {formatBRLFromCents(totalCents - (receivedCents ?? 0))}
              </span>
            ) : (
              <span
                className={cn(
                  'text-2xl font-semibold tabular-nums',
                  change ? 'text-success' : 'text-muted-foreground',
                )}
              >
                {formatBRLFromCents(change ?? 0)}
              </span>
            )}
          </div>
        </div>
      ) : null}
      {extras}
    </div>
  )
}
