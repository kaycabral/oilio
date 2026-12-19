'use server'

import { DEFAULT_MEASURE_UNIT, MAX_ITEM_QUANTITY, MEASURE_UNITS } from '@/domain'
import { stockShortages, type StockShortage } from '@/features/orders/core/stock-shortage'
import { sessionDb } from '@/shared/db/client'
import { requireCan } from '@/shared/org/membership'
import { z } from 'zod'

const Input = z.object({
  unitId: z.string().min(1),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().positive().max(MAX_ITEM_QUANTITY),
      }),
    )
    .max(500),
})

const StockRecord = z.record(z.string(), z.number())

/**
 * @remarks Products the sale would take below zero at the unit, for a warning
 * before closing. Never blocks: on any failure there is simply no warning.
 */
export async function loadStockShortages(raw: z.input<typeof Input>): Promise<StockShortage[]> {
  const parsed = Input.safeParse(raw)
  if (!parsed.success || parsed.data.lines.length === 0) return []
  const access = await requireCan('canCharge')
  if (!access.ok) return []
  const { unitId, lines } = parsed.data
  const ids = [...new Set(lines.map((line) => line.productId))]
  const db = await sessionDb()
  const { data, error } = await db
    .from('catalog_items')
    .select('id, name, measure_unit, unit_stock')
    .eq('org_id', access.ctx.membership.orgId)
    .eq('kind', 'product')
    .in('id', ids)
  if (error) return []
  const stock: Record<string, number> = {}
  const product = new Map(data.map((row) => [row.id, row]))
  for (const row of data) {
    const counted = StockRecord.safeParse(row.unit_stock)
    const atUnit = counted.success ? counted.data[unitId] : undefined
    if (atUnit !== undefined) stock[row.id] = atUnit
  }
  return stockShortages(
    lines.flatMap((line) => {
      const row = product.get(line.productId)
      if (!row) return []
      return [
        {
          productId: line.productId,
          name: row.name,
          measureUnit: MEASURE_UNITS.find((u) => u === row.measure_unit) ?? DEFAULT_MEASURE_UNIT,
          quantity: line.quantity,
        },
      ]
    }),
    stock,
  )
}
