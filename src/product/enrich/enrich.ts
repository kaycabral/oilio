import { toEan } from './html'
import { buildConsensus } from './name/consensus'
import { agileSource } from './sources/agile'
import { goUpcSource } from './sources/go-upc'
import { vtexSource } from './sources/vtex'
import type { Consensus, FetchText, Observation, ObservationSource } from './types'

export const DEFAULT_SOURCES: readonly ObservationSource[] = [
  vtexSource('www.obramax.com.br'),
  vtexSource('www.telhanorte.com.br'),
  vtexSource('www.joli.com.br'),
  agileSource('www.casacardao.com.br'),
  agileSource('www.dantasdistribuidora.com.br'),
  agileSource('www.comercialbatista.com.br'),
  goUpcSource(),
]

export interface Enrichment {
  readonly observations: readonly Observation[]
  readonly unavailable: readonly string[]
  readonly consensus: Consensus | null
}

/**
 * @remarks Asks the sources about a GTIN in order and builds the consensus. A
 * source that cannot answer now is listed in `unavailable` (no observation is
 * recorded for it); once a source of a `group` finds the product, the rest of
 * that group is skipped to spare requests.
 */
export async function enrichGtin(
  gtin14: string,
  fetchText: FetchText,
  sources: readonly ObservationSource[] = DEFAULT_SOURCES,
): Promise<Enrichment> {
  const ean = toEan(gtin14)
  const observations: Observation[] = []
  const unavailable: string[] = []
  const satisfied = new Set<string>()
  for (const source of sources) {
    if (source.group !== undefined && satisfied.has(source.group)) continue
    try {
      const observation = await source.observe(ean, fetchText)
      observations.push(observation)
      if (observation.found && source.group !== undefined) satisfied.add(source.group)
    } catch {
      unavailable.push(source.id)
    }
  }
  const weights = new Map(sources.map((source) => [source.id, source.weight]))
  return { observations, unavailable, consensus: buildConsensus(observations, weights) }
}

export function shouldReplaceName(
  current: { readonly score: number; readonly source: string } | null,
  next: Consensus,
): boolean {
  if (current === null) return true
  return current.source !== 'official' && next.score > current.score
}
