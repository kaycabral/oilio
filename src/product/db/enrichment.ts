import type { Consensus, Observation } from '../enrich'
import type { ProductDbClient } from './repository'

export interface QueuedGtin {
  readonly gtin14: string
  readonly attempts: number
}

export interface CurrentName {
  readonly score: number
  readonly source: string
}

/** @remarks Enrichment persistence (queue, observations, consensus) over the service-role Data API. */
export class SupabaseEnrichmentStore {
  constructor(private readonly db: ProductDbClient) {}

  async due(now: Date, limit: number, gtin14?: string): Promise<QueuedGtin[]> {
    let query = this.db
      .from('product_enrichment_queue')
      .select('gtin14, attempts')
      .lte('next_attempt_at', now.toISOString())
      .order('next_attempt_at')
      .limit(limit)
    if (gtin14 !== undefined) query = query.eq('gtin14', gtin14)
    const { data, error } = await query
    if (error) throw error
    return data
  }

  async saveObservations(
    gtin14: string,
    observations: readonly Observation[],
    now: Date,
  ): Promise<void> {
    if (observations.length === 0) return
    const { error } = await this.db.from('product_observations').upsert(
      observations.map((observation) => ({
        gtin14,
        source: observation.source,
        found: observation.found,
        name: observation.name,
        brand: observation.brand,
        category: observation.category,
        ncm: observation.ncm,
        photo_url: observation.photoUrl,
        url: observation.url,
        observed_at: now.toISOString(),
      })),
      { onConflict: 'gtin14,source' },
    )
    if (error) throw error
  }

  async currentName(gtin14: string): Promise<CurrentName | null> {
    const { data, error } = await this.db
      .from('products')
      .select('name_score, source')
      .eq('gtin14', gtin14)
      .maybeSingle()
    if (error) throw error
    return data === null ? null : { score: data.name_score, source: data.source }
  }

  async applyConsensus(gtin14: string, consensus: Consensus, now: Date): Promise<void> {
    const { error } = await this.db.from('products').upsert(
      {
        gtin14,
        name: consensus.name,
        brand: consensus.brand,
        ncm: consensus.ncm,
        category: consensus.category,
        photo_url: consensus.photoUrl,
        name_score: consensus.score,
        name_leftovers: [...consensus.leftovers],
        source: 'external',
        updated_at: now.toISOString(),
      },
      { onConflict: 'gtin14' },
    )
    if (error) throw error
  }

  async finish(gtin14: string): Promise<void> {
    const { error } = await this.db.from('product_enrichment_queue').delete().eq('gtin14', gtin14)
    if (error) throw error
  }

  async retryLater(gtin14: string, attempts: number, nextAttemptAt: Date): Promise<void> {
    const { error } = await this.db
      .from('product_enrichment_queue')
      .update({ attempts, next_attempt_at: nextAttemptAt.toISOString() })
      .eq('gtin14', gtin14)
    if (error) throw error
  }
}
