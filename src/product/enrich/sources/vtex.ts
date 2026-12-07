import { missing } from '../html'
import type { Observation, ObservationSource } from '../types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

function lastSegment(path: string | null): string | null {
  const segments = path?.split('/').filter((segment) => segment.trim() !== '') ?? []
  return segments.at(-1)?.trim() ?? null
}

export function parseVtex(source: string, body: string, ean: string): Observation {
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    return missing(source)
  }
  for (const product of records(data)) {
    const item = records(product.items).find((candidate) => text(candidate.ean) === ean)
    if (item === undefined) continue
    const categories: unknown[] = Array.isArray(product.categories) ? product.categories : []
    return {
      source,
      found: true,
      name: text(product.productName),
      brand: text(product.brand),
      category: lastSegment(text(categories[0])),
      ncm: null,
      photoUrl: text(records(item.images)[0]?.imageUrl),
      url: text(product.link),
    }
  }
  return missing(source)
}

/** @remarks A VTEX storefront's public catalog search, matched by the item EAN. */
export function vtexSource(host: string, weight = 3): ObservationSource {
  const id = `vtex:${host.replace(/^www\./, '')}`
  return {
    id,
    weight,
    async observe(ean, fetchText) {
      const body = await fetchText(
        `https://${host}/api/catalog_system/pub/products/search?fq=alternateIds_Ean:${ean}`,
      )
      return body === null ? missing(id) : parseVtex(id, body, ean)
    },
  }
}
