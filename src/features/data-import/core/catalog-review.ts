import { normalizeSearch } from '@/domain'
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

/** @remarks What the org already has, to suggest links: its items and the links of earlier imports. */
export type ExistingCatalog = {
  categories: readonly { id: string; name: string }[]
  items: readonly {
    id: string
    kind: 'service' | 'product'
    name: string
    sku: string | null
    gtin14: string | null
  }[]
  links: Readonly<Record<string, string>>
}

export type ReviewAction =
  { action: 'create' } | { action: 'skip' } | { action: 'link'; localId: string }

export type ReviewChoice = ReviewAction & { entity: CatalogEntity; externalId: string }

export function linkKey(entity: CatalogEntity, externalId: string): string {
  return `${entity}:${externalId}`
}

function sameName(a: string, b: string): boolean {
  return normalizeSearch(a).replace(/\s+/g, ' ') === normalizeSearch(b).replace(/\s+/g, ' ')
}

function candidates(entry: CatalogPlanEntry, existing: ExistingCatalog) {
  if (entry.entity === 'category') return existing.categories
  return existing.items.filter((item) => item.kind === entry.entity)
}

function matchFor(entry: CatalogPlanEntry, existing: ExistingCatalog): string | null {
  const pool = candidates(entry, existing)
  const linked = existing.links[linkKey(entry.entity, entry.externalId)]
  if (linked !== undefined && pool.some((c) => c.id === linked)) return linked
  if (entry.entity === 'product') {
    const items = existing.items.filter((item) => item.kind === 'product')
    const byGtin = entry.gtin14 ? items.find((item) => item.gtin14 === entry.gtin14) : undefined
    if (byGtin) return byGtin.id
    const bySku = entry.sku ? items.find((item) => item.sku === entry.sku) : undefined
    if (bySku) return bySku.id
  }
  return pool.find((c) => sameName(c.name, entry.name))?.id ?? null
}

/**
 * @remarks The suggestion for one item: link to the org's item it matches (an
 * earlier import's link, then barcode, code, name); with no match, create it
 * when the org has nothing of that kind yet, else leave it out, so a catalog
 * already in use is not filled with the other system's names unasked.
 */
export function suggestAction(entry: CatalogPlanEntry, existing: ExistingCatalog): ReviewAction {
  const match = matchFor(entry, existing)
  if (match !== null) return { action: 'link', localId: match }
  return candidates(entry, existing).length === 0 ? { action: 'create' } : { action: 'skip' }
}

export function suggestChoices(
  plan: readonly CatalogPlanEntry[],
  existing: ExistingCatalog,
): ReviewChoice[] {
  return plan.map((entry) => ({
    entity: entry.entity,
    externalId: entry.externalId,
    ...suggestAction(entry, existing),
  }))
}

/** @remarks The branch whose stock comes in: the only one, else none until the owner picks. */
export function defaultBranch(branches: readonly CatalogBranch[]): string | null {
  return branches.length === 1 ? (branches[0]?.id ?? null) : null
}

export function countChoices(choices: readonly ReviewChoice[]): {
  create: number
  link: number
  skip: number
} {
  return {
    create: choices.filter((c) => c.action === 'create').length,
    link: choices.filter((c) => c.action === 'link').length,
    skip: choices.filter((c) => c.action === 'skip').length,
  }
}

export const ReviewChoices = z.array(
  z.discriminatedUnion('action', [
    z.object({
      entity: z.enum(CATALOG_ENTITIES),
      externalId: z.string().min(1),
      action: z.literal('create'),
    }),
    z.object({
      entity: z.enum(CATALOG_ENTITIES),
      externalId: z.string().min(1),
      action: z.literal('skip'),
    }),
    z.object({
      entity: z.enum(CATALOG_ENTITIES),
      externalId: z.string().min(1),
      action: z.literal('link'),
      localId: z.string().min(1),
    }),
  ]),
)
