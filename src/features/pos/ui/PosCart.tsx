'use client'

import {
  allowsFraction,
  formatQuantity,
  formatQuantityWithUnit,
  MEASURE_UNIT_SYMBOL,
} from '@/domain'
import { lineTotalCents, type Cart, type CartLine } from '@/features/pos/core/cart'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Button, cn, EmptyState, Input } from '@cbrl/design'
import { Minus, Plus, ScanBarcode, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/**
 * @remarks The receipt being built: one row per line, newest at the bottom as on
 * a supermarket screen, the last touched row highlighted and scrolled into view.
 * Every quantity can be typed (comma decimals for units sold in fractions, like
 * kg, m³ or milheiro); unit lines also get − / + steppers.
 */
export function PosCart({
  cart,
  flash,
  disabled,
  onQuantity,
  onQuantityText,
  onRemove,
}: {
  cart: Cart
  flash: number
  disabled: boolean
  onQuantity: (index: number, quantity: number) => void
  onQuantityText: (index: number, raw: string) => void
  onRemove: (index: number) => void
}) {
  const lastIndex = cart.lines.findLastIndex((l) => l.productId === cart.lastProductId)
  const lastRow = useRef<HTMLLIElement>(null)

  useEffect(() => {
    lastRow.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [flash, lastIndex])

  if (cart.lines.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          icon={<ScanBarcode />}
          title="Caixa livre"
          description="Bipe o primeiro produto para começar a venda. Para vários iguais, digite a quantidade e * antes do código (3*789…)."
        />
      </div>
    )
  }

  return (
    <ol aria-label="Itens da venda" className="divide-border-subtle divide-y">
      {cart.lines.map((line, index) => {
        const weighed = allowsFraction(line.measureUnit)
        const isLast = index === lastIndex
        return (
          <li
            key={`${line.productId}-${index}`}
            ref={isLast ? lastRow : undefined}
            data-last={isLast || undefined}
            className={cn(
              'grid grid-cols-[2rem_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors sm:grid-cols-[2rem_1fr_auto_7rem_auto] sm:px-6',
              isLast && 'bg-success-muted/60',
            )}
          >
            <span
              aria-hidden="true"
              className="text-muted-foreground text-sm tabular-nums"
              key={isLast ? flash : undefined}
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-ui truncate font-medium">{line.name}</p>
              <p className="text-muted-foreground text-sm tabular-nums">
                {formatQuantityWithUnit(line.quantity, line.measureUnit)} ×{' '}
                {formatBRLFromCents(line.unitPriceCents)}
                {weighed ? `/${line.measureUnit}` : ''}
              </p>
            </div>
            <div className="col-start-2 row-start-2 flex items-center gap-1 sm:col-start-auto sm:row-start-auto">
              {weighed ? null : (
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Diminuir ${line.name}`}
                  disabled={disabled}
                  onClick={() => onQuantity(index, line.quantity - 1)}
                >
                  <Minus />
                </Button>
              )}
              <LineQuantity
                line={line}
                disabled={disabled}
                onCommit={(raw) => onQuantityText(index, raw)}
              />
              {weighed ? (
                <span className="text-muted-foreground text-sm">
                  {MEASURE_UNIT_SYMBOL[line.measureUnit]}
                </span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Aumentar ${line.name}`}
                  disabled={disabled}
                  onClick={() => onQuantity(index, line.quantity + 1)}
                >
                  <Plus />
                </Button>
              )}
            </div>
            <span className="col-start-3 row-start-1 text-right font-semibold tabular-nums sm:col-start-auto sm:row-start-auto">
              {formatBRLFromCents(lineTotalCents(line))}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remover ${line.name}`}
              disabled={disabled}
              className="text-muted-foreground hover:text-destructive col-start-3 row-start-2 justify-self-end sm:col-start-auto sm:row-start-auto"
              onClick={() => onRemove(index)}
            >
              <Trash2 />
            </Button>
          </li>
        )
      })}
    </ol>
  )
}

function LineQuantity({
  line,
  disabled,
  onCommit,
}: {
  line: CartLine
  disabled: boolean
  onCommit: (raw: string) => void
}) {
  const shown = formatQuantity(line.quantity)
  const [text, setText] = useState(shown)
  const [editing, setEditing] = useState(false)
  const cancelled = useRef(false)
  const fraction = allowsFraction(line.measureUnit)

  return (
    <Input
      value={editing ? text : shown}
      inputMode={fraction ? 'decimal' : 'numeric'}
      autoComplete="off"
      aria-label={`Quantidade de ${line.name}`}
      disabled={disabled}
      className={cn('h-8 px-1 text-center font-medium tabular-nums', fraction ? 'w-20' : 'w-14')}
      onFocus={(event) => {
        cancelled.current = false
        setText(shown)
        setEditing(true)
        event.currentTarget.select()
      }}
      onChange={(event) => setText(event.target.value.replace(/[^\d.,]/g, ''))}
      onBlur={() => {
        setEditing(false)
        if (!cancelled.current && text !== shown) onCommit(text)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          cancelled.current = true
          event.currentTarget.blur()
        }
      }}
    />
  )
}
