import { firstMatch, missing, onlyNcm } from '../html'
import type { Observation, ObservationSource } from '../types'

const MAX_CANDIDATES = 5

export function agileCandidates(html: string, host: string): string[] {
  const escaped = host.replace(/\./g, '\\.')
  const pattern = new RegExp(`href="(https://${escaped}/[a-z0-9-]+-\\d+-\\d+)"`, 'g')
  const links = [...html.matchAll(pattern)].flatMap((match) => match.slice(1, 2))
  return [...new Set(links)].slice(0, MAX_CANDIDATES)
}

export function parseAgileProduct(
  source: string,
  html: string,
  ean: string,
  url: string,
): Observation | null {
  const productEan = firstMatch(html, /product__features--ean">[^:<]*:\s*([0-9]+)/)
  if (productEan !== ean) return null
  return {
    source,
    found: true,
    name: firstMatch(html, /<h1 class="product__name">([^<]*)/),
    brand: firstMatch(html, /product__features--marca">[^<]*<a[^>]*>([^<]*)/),
    category: null,
    ncm: onlyNcm(firstMatch(html, /product__features--ncm">[^:<]*:\s*([0-9.]+)/)),
    photoUrl: firstMatch(html, /property="og:image" content="([^"]*)"/),
    url,
  }
}

/** @remarks An Agile B2B storefront: fuzzy code search, confirmed on the product page EAN. */
export function agileSource(host: string, weight = 1): ObservationSource {
  const id = `agile:${host.replace(/^www\./, '')}`
  return {
    id,
    weight,
    group: 'agile',
    async observe(ean, fetchText) {
      const search = await fetchText(`https://${host}/busca?s=${ean}`)
      if (search === null) return missing(id)
      for (const url of agileCandidates(search, host)) {
        const page = await fetchText(url)
        const observation = page === null ? null : parseAgileProduct(id, page, ean, url)
        if (observation !== null) return observation
      }
      return missing(id)
    },
  }
}
