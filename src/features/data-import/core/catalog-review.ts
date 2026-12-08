import { z } from 'zod'

export const CATALOG_ENTITIES = ['category', 'service', 'product'] as const
export type CatalogEntity = (typeof CATALOG_ENTITIES)[number]

const ImportNote = z.enum(['duration_defaulted', 'barcode_to_sku', 'barcode_dropped'])
export type ImportNote = z.infer<typeof ImportNote>

const Base = z.object({
  externalId: z.string().min(1),
  name: z.string().min(1),
  notes: z.array(ImportNote).default([]),
})

const Priced = Base.extend({
  categoryExternalId: z.string().nullable(),
  priceCents: z.number().int().min(0),
  active: z.boolean(),
  publicVisible: z.boolean(),
})

export const CatalogPlanEntry = z.discriminatedUnion('entity', [
  Base.extend({ entity: z.literal('category') }),
  Priced.extend({ entity: z.literal('service'), durationMinutes: z.number().int().positive() }),
  Priced.extend({
    entity: z.literal('product'),
    sku: z.string().nullable(),
    gtin14: z.string().nullable(),
    stockByBranch: z.record(z.string(), z.number()),
  }),
])
export type CatalogPlanEntry = z.infer<typeof CatalogPlanEntry>

export const CatalogBranch = z.object({ id: z.string().min(1), name: z.string() })
export type CatalogBranch = z.infer<typeof CatalogBranch>

export const CatalogImportSummary = z.object({ branches: z.array(CatalogBranch) })
export type CatalogImportSummary = z.infer<typeof CatalogImportSummary>

export type ReviewChoice = {
  entity: CatalogEntity
  externalId: string
  action: 'create'
}

/** @remarks Every item read comes in as new: an import never asks item by item, and a repeat import may duplicate. */
export function importEverything(plan: readonly CatalogPlanEntry[]): ReviewChoice[] {
  return plan.map((entry) => ({
    entity: entry.entity,
    externalId: entry.externalId,
    action: 'create',
  }))
}

/** @remarks The branch whose stock comes in: the only one, else none until the owner picks. */
export function defaultBranch(branches: readonly CatalogBranch[]): string | null {
  return branches.length === 1 ? (branches[0]?.id ?? null) : null
}

export const ReviewChoices = z.array(
  z.object({
    entity: z.enum(CATALOG_ENTITIES),
    externalId: z.string().min(1),
    action: z.literal('create'),
  }),
)
