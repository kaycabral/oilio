export { DEFAULT_SOURCES, enrichGtin, shouldReplaceName, type Enrichment } from './enrich'
export { createFetchText, type FetchTextOptions } from './http'
export { buildConsensus } from './name/consensus'
export {
  RETRY_DELAYS_HOURS,
  nextStep,
  processEnrichmentQueue,
  type EnrichmentQueueStore,
  type ProcessOptions,
  type ProcessReport,
  type QueueStep,
} from './process'
export { SourceUnavailableError } from './types'
export type { Consensus, FetchText, Observation, ObservationSource } from './types'
