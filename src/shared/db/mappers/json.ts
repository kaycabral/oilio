import type { Json } from '@/shared/db/database.types'

/** @remarks
 * Converts a domain value (readonly arrays, nested structs) into the `Json`
 * the generated insert types expect. `undefined` object fields are dropped,
 * as `JSON.stringify` would; non-JSON values are rejected.
 */
export function toJson(value: unknown): Json {
  if (value === null) return null
  if (typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('toJson: non-finite number')
    return value
  }
  if (Array.isArray(value)) return value.map((item: unknown) => toJson(item))
  if (typeof value === 'object') {
    const out: { [key: string]: Json } = {}
    for (const [key, field] of Object.entries(value)) {
      if (field !== undefined) out[key] = toJson(field)
    }
    return out
  }
  throw new TypeError(`toJson: unsupported ${typeof value}`)
}

/** @remarks {@link toJson} for NOT NULL jsonb columns: rejects `null`/`undefined`. */
export function toJsonValue(value: unknown): NonNullable<Json> {
  const json = toJson(value)
  if (json === null) throw new TypeError('toJsonValue: null for a NOT NULL jsonb column')
  return json
}

export function toJsonOrNull(value: unknown): Json | null {
  return value === null || value === undefined ? null : toJson(value)
}

/** @remarks Normalizes a Postgres timestamp to the ISO-8601 form the domain stores. */
export function iso(timestamp: string): string {
  return new Date(timestamp).toISOString()
}

export function isoOrNull(timestamp: string | null): string | null {
  return timestamp === null ? null : iso(timestamp)
}
