import { firstMatch, missing } from '../html'
import type { Observation, ObservationSource } from '../types'

const ID = 'go-upc'

function metadata(html: string, label: string): string | null {
  return firstMatch(html, new RegExp(`metadata-label">${label}</td>\\s*<td>([^<]*)`))
}

export function parseGoUpc(html: string, ean: string, url: string): Observation {
  const name = firstMatch(html, /<h1 class="product-name">([^<]*)/)
  if (name === null || metadata(html, 'EAN') !== ean) return missing(ID)
  return {
    source: ID,
    found: true,
    name,
    brand: metadata(html, 'Brand'),
    category: metadata(html, 'Category'),
    ncm: null,
    photoUrl: firstMatch(html, /<img src="(https:\/\/go-upc\.s3[^"]*)"/),
    url,
  }
}

/** @remarks go-upc's public product page (HTML), the last-resort fallback. */
export function goUpcSource(weight = 2): ObservationSource {
  return {
    id: ID,
    weight,
    async observe(ean, fetchText) {
      const url = `https://go-upc.com/search?q=${ean}`
      const html = await fetchText(url)
      return html === null ? missing(ID) : parseGoUpc(html, ean, url)
    },
  }
}
