import { lookupPostalCode, type PostalCodeFetch } from '@cbrl/br/postal-code'
import { isValidCnpj } from '@cbrl/br/tax-id'

export type LookupRequest =
  | { readonly kind: 'cnpj'; readonly taxId: string }
  | { readonly kind: 'postal_code'; readonly postalCode: string }

export type LookupError = 'invalid' | 'not_found' | 'upstream' | 'rate_limited'

export type LookupResult =
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false; readonly error: LookupError }

export interface LookupOptions {
  readonly fetch: PostalCodeFetch
  readonly now: () => number
  readonly limitPerMinute?: number
  readonly maxEntries?: number
}

const DAY = 86_400_000
const TTL = { cnpj: DAY, postal_code: 7 * DAY } as const
const MINUTE = 60_000

/** Parses the request body, `null` when it is not a known lookup. */
export function parseLookupRequest(value: unknown): LookupRequest | null {
  if (typeof value !== 'object' || value === null) return null
  const record: Record<string, unknown> = { ...value }
  if (record.kind === 'cnpj' && typeof record.taxId === 'string') {
    return { kind: 'cnpj', taxId: record.taxId }
  }
  if (record.kind === 'postal_code' && typeof record.postalCode === 'string') {
    return { kind: 'postal_code', postalCode: record.postalCode }
  }
  return null
}

/**
 * CNPJ (BrasilAPI, returned as is for the app to normalize) and CEP lookups,
 * with a per-isolate cache of found and not-found answers and a per-user
 * limit of requests per minute.
 */
export function createLookup(options: LookupOptions) {
  const limit = options.limitPerMinute ?? 30
  const maxEntries = options.maxEntries ?? 1000
  const cache = new Map<string, { readonly expires: number; readonly result: LookupResult }>()
  const recent = new Map<string, number[]>()

  function allow(userId: string): boolean {
    const now = options.now()
    const times = (recent.get(userId) ?? []).filter((time) => now - time < MINUTE)
    if (times.length >= limit) {
      recent.set(userId, times)
      return false
    }
    times.push(now)
    recent.set(userId, times)
    if (recent.size > maxEntries) recent.delete(recent.keys().next().value ?? '')
    return true
  }

  function remember(key: string, ttl: number, result: LookupResult): LookupResult {
    if (result.ok || result.error === 'not_found') {
      cache.set(key, { expires: options.now() + ttl, result })
      if (cache.size > maxEntries) cache.delete(cache.keys().next().value ?? '')
    }
    return result
  }

  async function cnpj(raw: string): Promise<LookupResult> {
    const taxId = raw.replace(/\D/g, '')
    if (!isValidCnpj(taxId)) return { ok: false, error: 'invalid' }
    return await cached(`cnpj:${taxId}`, TTL.cnpj, async () => {
      try {
        const res = await options.fetch(`https://brasilapi.com.br/api/cnpj/v1/${taxId}`, {
          headers: { 'user-agent': 'oilio' },
        })
        if (res.status === 404) return { ok: false, error: 'not_found' }
        if (!res.ok) return { ok: false, error: 'upstream' }
        const data: unknown = await res.json()
        return { ok: true, data }
      } catch {
        return { ok: false, error: 'upstream' }
      }
    })
  }

  async function postalCode(raw: string): Promise<LookupResult> {
    const digits = raw.replace(/\D/g, '')
    if (digits.length !== 8) return { ok: false, error: 'invalid' }
    return await cached(`postal_code:${digits}`, TTL.postal_code, async () => {
      const result = await lookupPostalCode(digits, { fetch: options.fetch })
      if (result.ok) return { ok: true, data: result.address }
      return { ok: false, error: result.reason === 'not-found' ? 'not_found' : result.reason }
    })
  }

  async function cached(
    key: string,
    ttl: number,
    load: () => Promise<LookupResult>,
  ): Promise<LookupResult> {
    const hit = cache.get(key)
    if (hit && hit.expires > options.now()) return hit.result
    cache.delete(key)
    return remember(key, ttl, await load())
  }

  return async (userId: string, request: LookupRequest): Promise<LookupResult> => {
    if (!allow(userId)) return { ok: false, error: 'rate_limited' }
    return request.kind === 'cnpj'
      ? await cnpj(request.taxId)
      : await postalCode(request.postalCode)
  }
}
