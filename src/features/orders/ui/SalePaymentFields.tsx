'use client'

import { PAYMENT_METHODS } from '@/domain'
import { loadStockShortages } from '@/features/orders/adapters/stock.actions'
import { PAYMENT_LABEL } from '@/features/orders/core/order-detail-format'
import {
  cashPartCents,
  cashSuggestionsCents,
  MAX_INVOICE_NOTE,
  nextPaymentRow,
  remainingCents,
  rowsToPayments,
  splitChangeCents,
  type PaymentRow,
} from '@/features/orders/core/sale-payment'
import { shortageText, type StockShortage } from '@/features/orders/core/stock-shortage'
import { formatBRLFromCents, maskBRLInput, parseBRLInput } from '@cbrl/br/money'
import {
  Banner,
  BannerDescription,
  BannerTitle,
  Button,
  cn,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@cbrl/design'
import { Plus, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

/**
 * @remarks One row per payment method (e.g. part PIX, part cash). The rows
 * must add up to the total; the line under them says what is still missing.
 */
export function SplitPaymentEditor({
  totalCents,
  rows,
  disabled,
  onRows,
}: {
  totalCents: number
  rows: readonly PaymentRow[]
  disabled?: boolean
  onRows: (rows: PaymentRow[]) => void
}) {
  const remaining = remainingCents(totalCents, rowsToPayments(rows))
  const update = (index: number, row: PaymentRow) =>
    onRows(rows.map((current, i) => (i === index ? row : current)))

  return (
    <fieldset className="flex flex-col gap-2" aria-label="Pagamento dividido">
      {rows.map((row, index) => (
        <div key={index} className="flex items-center gap-2">
          <Select
            value={row.method}
            disabled={disabled}
            onValueChange={(next) => {
              const method = PAYMENT_METHODS.find((m) => m === next)
              if (method) update(index, { ...row, method })
            }}
          >
            <SelectTrigger className="w-36 shrink-0" aria-label={`Forma ${index + 1}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAYMENT_METHODS.map((m) => (
                <SelectItem key={m} value={m}>
                  {PAYMENT_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={row.amount}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0,00"
            disabled={disabled}
            aria-label={`Valor ${index + 1}`}
            className="min-w-0 flex-1 tabular-nums"
            onChange={(event) =>
              update(index, { ...row, amount: maskBRLInput(event.target.value) })
            }
          />
          {rows.length > 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remover forma ${index + 1}`}
              disabled={disabled}
              onClick={() => onRows(rows.filter((_, i) => i !== index))}
            >
              <X />
            </Button>
          ) : null}
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || rows.length >= PAYMENT_METHODS.length}
          onClick={() => onRows([...rows, nextPaymentRow(totalCents, rows)])}
        >
          <Plus />
          Outra forma
        </Button>
        <span
          aria-live="polite"
          className={cn(
            'text-sm tabular-nums',
            remaining === 0 ? 'text-muted-foreground' : 'text-destructive font-medium',
          )}
        >
          {remaining > 0 ? `Faltam ${formatBRLFromCents(remaining)}` : null}
          {remaining < 0 ? `Passou ${formatBRLFromCents(-remaining)}` : null}
          {remaining === 0 ? 'Valor coberto' : null}
        </span>
      </div>
    </fieldset>
  )
}

/** @remarks Cash handed over, for the change on screen and on the NFC-e. Blank means the exact amount. */
export function CashReceivedField({
  rows,
  received,
  disabled,
  onReceived,
  quickPick = false,
}: {
  rows: readonly PaymentRow[]
  received: string
  disabled?: boolean
  onReceived: (value: string) => void
  quickPick?: boolean
}) {
  const id = useId()
  const payments = rowsToPayments(rows)
  const cash = cashPartCents(payments)
  if (cash === 0) return null
  const receivedCents = received.trim() === '' ? null : parseBRLInput(received)
  const change = splitChangeCents(payments, receivedCents)
  const short = receivedCents !== null && receivedCents < cash
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-3">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor={id}>Valor recebido em dinheiro</Label>
          <Input
            id={id}
            value={received}
            inputMode="numeric"
            autoComplete="off"
            placeholder={formatBRLFromCents(cash)}
            disabled={disabled}
            aria-invalid={short || undefined}
            className="tabular-nums"
            onChange={(event) => onReceived(maskBRLInput(event.target.value))}
          />
        </div>
        <div className="text-right" aria-live="polite">
          <p className="text-muted-foreground text-sm">Troco</p>
          <p className={cn('font-semibold tabular-nums', short && 'text-destructive')}>
            {short
              ? `Faltam ${formatBRLFromCents(cash - (receivedCents ?? 0))}`
              : formatBRLFromCents(change ?? 0)}
          </p>
        </div>
      </div>
      {quickPick ? (
        <div className="flex flex-wrap gap-1.5">
          {cashSuggestionsCents(cash).map((cents) => (
            <Button
              key={cents}
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              className="tabular-nums"
              onClick={() => onReceived(maskBRLInput(String(cents)))}
            >
              {cents === cash ? 'Exato' : formatBRLFromCents(cents)}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function InvoiceNoteField({
  value,
  disabled,
  onChange,
}: {
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Observação na nota (opcional)</Label>
      <Textarea
        id={id}
        value={value}
        rows={2}
        autoComplete="off"
        maxLength={MAX_INVOICE_NOTE}
        disabled={disabled}
        placeholder="Ex.: entregar na obra da Rua 7"
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

/** @remarks Shortages of the lines at the unit, refreshed shortly after they change. */
export function useStockShortages(
  unitId: string | null,
  lines: readonly { productId: string; quantity: number }[],
): StockShortage[] {
  const [shortages, setShortages] = useState<StockShortage[]>([])
  const latest = useRef(lines)
  latest.current = lines
  const key = lines.map((l) => `${l.productId}:${l.quantity}`).join('|')

  useEffect(() => {
    if (unitId === null || key === '') {
      setShortages([])
      return
    }
    let live = true
    const timer = window.setTimeout(() => {
      loadStockShortages({ unitId, lines: [...latest.current] })
        .then((found) => {
          if (live) setShortages(found)
        })
        .catch(() => {
          if (live) setShortages([])
        })
    }, 400)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [unitId, key])

  return shortages
}

export function StockWarning({ shortages }: { shortages: readonly StockShortage[] }) {
  if (shortages.length === 0) return null
  return (
    <Banner tone="warning" icon={<TriangleAlert />}>
      <BannerTitle>Estoque insuficiente</BannerTitle>
      <BannerDescription>
        {shortages.map(shortageText).join(' · ')}. A venda pode ser fechada, e o estoque ficará
        negativo.
      </BannerDescription>
    </Banner>
  )
}
