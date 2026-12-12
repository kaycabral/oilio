import { MEASURE_UNITS } from '@/domain'
import { z } from 'zod'
import type { PosProduct } from './cart'

export const FULL_SYNC_EVERY_MS = 12 * 60 * 60_000

export type CatalogChange = PosProduct & { readonly sellable: boolean }

export type StoredCatalog = {
  readonly products: readonly PosProduct[]
  readonly syncedAt: string
  readonly fullAt: string
}

/** @remarks Since when to ask for changes; a full reload every 12 hours also drops items deleted on the server, which a change list cannot report. */
export function sinceFor(stored: StoredCatalog | null, now: Date): string | null {
  if (stored === null) return null
  if (now.getTime() - Date.parse(stored.fullAt) > FULL_SYNC_EVERY_MS) return null
  return stored.syncedAt
}

function productOf(change: CatalogChange): PosProduct {
  return {
    id: change.id,
    name: change.name,
    priceCents: change.priceCents,
    measureUnit: change.measureUnit,
    sku: change.sku,
    gtin14: change.gtin14,
  }
}

export function applyCatalogChanges(
  stored: StoredCatalog | null,
  changes: readonly CatalogChange[],
  sync: { since: string | null; syncedAt: string },
): StoredCatalog {
  const byId = new Map<string, PosProduct>()
  if (sync.since !== null && stored !== null) {
    for (const product of stored.products) byId.set(product.id, product)
  }
  for (const change of changes) {
    if (change.sellable) byId.set(change.id, productOf(change))
    else byId.delete(change.id)
  }
  return {
    products: [...byId.values()],
    syncedAt: sync.syncedAt,
    fullAt: sync.since === null || stored === null ? sync.syncedAt : stored.fullAt,
  }
}

const StoredCatalogSchema = z.object({
  products: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      priceCents: z.number(),
      measureUnit: z.enum(MEASURE_UNITS),
      sku: z.string().nullable(),
      gtin14: z.string().nullable(),
    }),
  ),
  syncedAt: z.string(),
  fullAt: z.string(),
})

export function parseStoredCatalog(value: unknown): StoredCatalog | null {
  const parsed = StoredCatalogSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}
