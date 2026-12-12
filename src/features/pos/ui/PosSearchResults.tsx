'use client'

import type { PosProduct } from '@/features/pos/core/cart'
import { formatBRLFromCents } from '@cbrl/br/money'
import { cn } from '@cbrl/design'

/**
 * @remarks Name search results under the scan field. The field keeps focus and
 * drives the list with ↑/↓ and Enter (combobox pattern); a tap picks directly.
 */
export function PosSearchResults({
  id,
  results,
  highlight,
  onHighlight,
  onPick,
}: {
  id: string
  results: readonly PosProduct[]
  highlight: number
  onHighlight: (index: number) => void
  onPick: (product: PosProduct) => void
}) {
  if (results.length === 0) return null
  return (
    <ul
      id={id}
      role="listbox"
      aria-label="Produtos encontrados"
      className="bg-popover text-popover-foreground border-border absolute inset-x-4 top-full z-20 -mt-1 overflow-hidden rounded-xl border p-1 shadow-lg sm:inset-x-6"
    >
      {results.map((product, index) => {
        const code = product.sku ?? product.gtin14?.replace(/^0/, '') ?? null
        return (
          <li
            key={product.id}
            id={`${id}-${index}`}
            role="option"
            tabIndex={-1}
            aria-selected={index === highlight}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => onPick(product)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onPick(product)
            }}
            onMouseEnter={() => onHighlight(index)}
            className={cn(
              'flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5',
              index === highlight && 'bg-muted',
            )}
          >
            <span className="min-w-0">
              <span className="text-ui block truncate font-medium">{product.name}</span>
              {code ? (
                <span className="text-muted-foreground block text-xs tabular-nums">{code}</span>
              ) : null}
            </span>
            <span className="shrink-0 font-medium tabular-nums">
              {formatBRLFromCents(product.priceCents)}
              {product.measureUnit === 'un' ? '' : `/${product.measureUnit}`}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
