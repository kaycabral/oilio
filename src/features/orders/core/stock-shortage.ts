import { formatQuantityWithUnit, roundQuantity, type MeasureUnit } from '@/domain'

export interface StockLine {
  readonly productId: string
  readonly name: string
  readonly measureUnit: MeasureUnit
  readonly quantity: number
}

export interface StockShortage {
  readonly productId: string
  readonly name: string
  readonly measureUnit: MeasureUnit
  readonly available: number
  readonly wanted: number
}

/**
 * @remarks Products this sale would take below zero at the unit. Only products
 * whose stock is counted at the unit (an entry in `stockByProduct`) are
 * checked; the sale is never blocked, this only feeds a warning.
 */
export function stockShortages(
  lines: readonly StockLine[],
  stockByProduct: Readonly<Record<string, number>>,
): StockShortage[] {
  const wanted = new Map<string, StockShortage>()
  for (const line of lines) {
    const available = stockByProduct[line.productId]
    if (available === undefined) continue
    const current = wanted.get(line.productId)
    wanted.set(line.productId, {
      productId: line.productId,
      name: line.name,
      measureUnit: line.measureUnit,
      available,
      wanted: roundQuantity((current?.wanted ?? 0) + line.quantity),
    })
  }
  return [...wanted.values()].filter((s) => s.wanted > s.available)
}

export function shortageText(shortage: StockShortage): string {
  const available = Math.max(0, shortage.available)
  return `${shortage.name}: ${formatQuantityWithUnit(available, shortage.measureUnit)} em estoque, vendendo ${formatQuantityWithUnit(shortage.wanted, shortage.measureUnit)}`
}
