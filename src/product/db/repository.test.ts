import type { Database, Tables } from '@/shared/db/database.types'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { productFromRow, productToRow, SupabaseProductSource } from './repository'

const ROW: Tables<'products'> = {
  gtin14: '07891234567895',
  name: 'Pomada Modeladora',
  description: null,
  brand: 'Marca',
  photo_url: null,
  measures: { weightGrams: 120, heightMm: 'x', widthMm: 30 },
  ncm: '33059000',
  cest: null,
  utrib: 'UN',
  category: 'cabelo',
  source: 'external',
  name_score: 0,
  name_leftovers: [],
  created_at: '2026-06-01T00:00:00.000Z',
  updated_at: '2026-06-02T00:00:00.000Z',
}

type Result = { data: unknown; error: { code: string; message: string } | null }

type Request = { method: string; url: URL; body: string | null; prefer: string | null }

function source(result: Result) {
  const requests: Request[] = []
  const fetchStub: typeof fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const headers = new Headers(init?.headers)
    requests.push({
      method: init?.method ?? 'GET',
      url,
      body: typeof init?.body === 'string' ? init.body : null,
      prefer: headers.get('Prefer'),
    })
    const status = result.error ? 403 : 200
    return Promise.resolve(
      new Response(JSON.stringify(result.error ?? result.data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  }
  const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key', {
    accessToken: () => Promise.resolve(null),
    global: { fetch: fetchStub },
  })
  return { repo: new SupabaseProductSource(client), requests }
}

describe('product row mapping', () => {
  it('maps a row to the stored product, keeping only numeric measures', () => {
    expect(productFromRow(ROW)).toMatchObject({
      gtin14: ROW.gtin14,
      photoUrl: null,
      measures: { weightGrams: 120, widthMm: 30 },
      createdAt: new Date(ROW.created_at),
    })
  })

  it('reads non-object measures as null', () => {
    expect(productFromRow({ ...ROW, measures: null }).measures).toBeNull()
    expect(productFromRow({ ...ROW, measures: [1] }).measures).toBeNull()
  })

  it('maps a new product to an insert row, defaulting optional fields to null', () => {
    const now = new Date('2026-07-01T00:00:00.000Z')
    expect(productToRow({ gtin14: ROW.gtin14, name: 'X', source: 'official' }, now)).toEqual({
      gtin14: ROW.gtin14,
      name: 'X',
      description: null,
      brand: null,
      photo_url: null,
      measures: null,
      ncm: null,
      cest: null,
      utrib: null,
      category: null,
      source: 'official',
      updated_at: now.toISOString(),
    })
    expect(
      productToRow(
        { gtin14: ROW.gtin14, name: 'X', source: 'official', measures: { depthMm: 5 } },
        now,
      ).measures,
    ).toEqual({ depthMm: 5 })
  })
})

describe('SupabaseProductSource', () => {
  it('finds by GTIN-14', async () => {
    const { repo, requests } = source({ data: ROW, error: null })
    expect((await repo.findByGtin14(ROW.gtin14))?.name).toBe(ROW.name)
    expect(requests[0]?.url.searchParams.get('gtin14')).toBe(`eq.${ROW.gtin14}`)
    expect(await source({ data: null, error: null }).repo.findByGtin14('x')).toBeNull()
  })

  it('upserts on the GTIN-14 key and returns the stored row', async () => {
    const { repo, requests } = source({ data: ROW, error: null })
    const stored = await repo.upsert({ gtin14: ROW.gtin14, name: 'X', source: 'official' })
    expect(stored.gtin14).toBe(ROW.gtin14)
    expect(requests[0]?.method).toBe('POST')
    expect(requests[0]?.url.searchParams.get('on_conflict')).toBe('gtin14')
    expect(requests[0]?.prefer).toContain('resolution=merge-duplicates')
  })

  it('searches by name through the trigram search function', async () => {
    const { repo, requests } = source({ data: [ROW], error: null })
    expect(await repo.searchByName('50%_off', 5)).toHaveLength(1)
    expect(requests[0]?.method).toBe('POST')
    expect(requests[0]?.url.pathname).toBe('/rest/v1/rpc/search_products')
    expect(requests[0]?.body).toBe(JSON.stringify({ p_query: '50%_off', p_limit: 5 }))
  })

  it('throws the Data API error on every operation', async () => {
    const error = { code: '42501', message: 'denied' }
    const { repo } = source({ data: null, error })
    await expect(repo.findByGtin14('x')).rejects.toMatchObject(error)
    await expect(repo.upsert({ gtin14: 'x', name: 'X', source: 'official' })).rejects.toMatchObject(
      error,
    )
    await expect(repo.searchByName('x', 1)).rejects.toMatchObject(error)
  })
})
