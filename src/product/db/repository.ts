import type { Database, Json, Tables, TablesInsert } from '@/shared/db/database.types'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ProductSource } from '../port/source'
import type { NewProduct, ProductMeasures, StoredProduct } from '../schema'

export type ProductDbClient = SupabaseClient<Database>

type ProductRow = Tables<'product'>

const MEASURE_KEYS = ['weightGrams', 'heightMm', 'widthMm', 'depthMm'] as const

function measuresFromJson(value: Json | null): ProductMeasures | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const measures: { -readonly [K in keyof ProductMeasures]: ProductMeasures[K] } = {}
  for (const key of MEASURE_KEYS) {
    const raw = value[key]
    if (typeof raw === 'number') measures[key] = raw
  }
  return measures
}

function measuresToJson(measures: ProductMeasures | null | undefined): Json | null {
  if (!measures) return null
  const json: { [key: string]: Json } = {}
  for (const key of MEASURE_KEYS) {
    const value = measures[key]
    if (typeof value === 'number') json[key] = value
  }
  return json
}

export function productFromRow(row: ProductRow): StoredProduct {
  return {
    gtin14: row.gtin14,
    name: row.name,
    description: row.description,
    brand: row.brand,
    photoUrl: row.photo_url,
    measures: measuresFromJson(row.measures),
    ncm: row.ncm,
    cest: row.cest,
    utrib: row.utrib,
    category: row.category,
    source: row.source,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  }
}

export function productToRow(input: NewProduct, now: Date): TablesInsert<'product'> {
  return {
    gtin14: input.gtin14,
    name: input.name,
    description: input.description ?? null,
    brand: input.brand ?? null,
    photo_url: input.photoUrl ?? null,
    measures: measuresToJson(input.measures),
    ncm: input.ncm ?? null,
    cest: input.cest ?? null,
    utrib: input.utrib ?? null,
    category: input.category ?? null,
    source: input.source,
    updated_at: now.toISOString(),
  }
}

function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/** @remarks {@link ProductSource} over the Supabase Data API (`product` table). */
export class SupabaseProductSource implements ProductSource {
  constructor(private readonly db: ProductDbClient) {}

  async findByGtin14(gtin14: string): Promise<StoredProduct | null> {
    const { data, error } = await this.db
      .from('product')
      .select('*')
      .eq('gtin14', gtin14)
      .maybeSingle()
    if (error) throw error
    return data ? productFromRow(data) : null
  }

  async upsert(input: NewProduct): Promise<StoredProduct> {
    const { data, error } = await this.db
      .from('product')
      .upsert(productToRow(input, new Date()), { onConflict: 'gtin14' })
      .select('*')
      .single()
    if (error) throw error
    return productFromRow(data)
  }

  async searchByName(query: string, limit: number): Promise<StoredProduct[]> {
    const { data, error } = await this.db
      .from('product')
      .select('*')
      .ilike('name', likePattern(query))
      .order('name')
      .limit(limit)
    if (error) throw error
    return data.map(productFromRow)
  }
}
