import { z } from 'zod'

const UnitStock = z.record(z.string(), z.coerce.number())

/** @remarks Network-wide stock of a `catalog_items` row: the sum of its per-unit counts. */
export function totalUnitStock(value: unknown): number {
  const parsed = UnitStock.safeParse(value ?? {})
  if (!parsed.success) return 0
  return Object.values(parsed.data).reduce((acc, qty) => acc + qty, 0)
}
