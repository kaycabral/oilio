import { DEFAULT_SOURCES, enrichGtin, shouldReplaceName, type Enrichment } from './enrich'
import type { Consensus, FetchText, Observation, ObservationSource } from './types'

export interface EnrichmentQueueStore {
  due(
    now: Date,
    limit: number,
    gtin14?: string,
  ): Promise<readonly { readonly gtin14: string; readonly attempts: number }[]>
  saveObservations(gtin14: string, observations: readonly Observation[], now: Date): Promise<void>
  currentName(gtin14: string): Promise<{ readonly score: number; readonly source: string } | null>
  applyConsensus(gtin14: string, consensus: Consensus, now: Date): Promise<void>
  finish(gtin14: string): Promise<void>
  retryLater(gtin14: string, attempts: number, nextAttemptAt: Date): Promise<void>
}

export const RETRY_DELAYS_HOURS: readonly number[] = [1, 24, 24 * 7]

export type QueueStep =
  | { readonly kind: 'finish' }
  | { readonly kind: 'retry'; readonly attempts: number; readonly at: Date }

/**
 * @remarks A GTIN leaves the queue once it is well found (every source answered
 * and there is a name); otherwise it is retried on a growing delay, and dropped
 * after the last one.
 */
export function nextStep(attempts: number, enrichment: Enrichment, now: Date): QueueStep {
  const settled = enrichment.unavailable.length === 0 && enrichment.consensus !== null
  const delay = RETRY_DELAYS_HOURS[attempts]
  if (settled || delay === undefined) return { kind: 'finish' }
  return { kind: 'retry', attempts: attempts + 1, at: new Date(now.getTime() + delay * 3_600_000) }
}

export interface ProcessOptions {
  readonly limit: number
  readonly deadline: number
  readonly gtin14?: string
  readonly clock?: () => number
  readonly sources?: readonly ObservationSource[]
}

export interface ProcessReport {
  readonly processed: number
  readonly renamed: readonly { readonly gtin14: string; readonly name: string }[]
}

/** @remarks Works the due part of the queue until `limit` GTINs or the `deadline` (epoch ms). */
export async function processEnrichmentQueue(
  store: EnrichmentQueueStore,
  fetchText: FetchText,
  options: ProcessOptions,
): Promise<ProcessReport> {
  const clock = options.clock ?? Date.now
  const due = await store.due(new Date(clock()), options.limit, options.gtin14)
  let processed = 0
  const renamed: { gtin14: string; name: string }[] = []
  for (const { gtin14, attempts } of due) {
    if (clock() >= options.deadline) break
    const enrichment = await enrichGtin(gtin14, fetchText, options.sources ?? DEFAULT_SOURCES)
    const now = new Date(clock())
    await store.saveObservations(gtin14, enrichment.observations, now)
    const { consensus } = enrichment
    if (consensus !== null && shouldReplaceName(await store.currentName(gtin14), consensus)) {
      await store.applyConsensus(gtin14, consensus, now)
      renamed.push({ gtin14, name: consensus.name })
    }
    const step = nextStep(attempts, enrichment, now)
    if (step.kind === 'finish') await store.finish(gtin14)
    else await store.retryLater(gtin14, step.attempts, step.at)
    processed += 1
  }
  return { processed, renamed }
}
