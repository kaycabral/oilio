export {
  classifyPrefix,
  computeCheckDigit,
  hasValidCheckDigit,
  resolveFallback,
  validateGtin,
  type FallbackIdentity,
  type GtinRejected,
  type GtinRejectionReason,
  type GtinResult,
  type GtinValid,
  type PrefixClass,
} from './gtin'

export {
  PRODUCT_SOURCES,
  type NewProduct,
  type ProductMeasures,
  type ProductSourceKind,
  type StoredProduct,
} from './schema'

export { SupabaseProductSource, productFromRow, productToRow, type ProductDbClient } from './db'
export type { ProductSource } from './port/source'

export { lookupByGtin } from './lookup'
export type { LookupResult } from './lookup'

export {
  DEFAULT_SEARCH_LIMIT,
  MIN_SEARCH_TERM_LENGTH,
  normalizeSearchTerm,
  searchProductsByName,
} from './lookup'
export type { NameSearchResult } from './lookup'

export { autoContribute } from './contribute'
export type { ContributableAttributes, ContributionResult } from './contribute'

export { resolveProduct } from './engine'
export type { ResolveOutcome } from './engine'

export { SupabaseEnrichmentStore } from './db'
export type { CurrentName, QueuedGtin } from './db'
export {
  DEFAULT_SOURCES,
  SourceUnavailableError,
  buildConsensus,
  createFetchText,
  enrichGtin,
  processEnrichmentQueue,
  shouldReplaceName,
} from './enrich'
export type {
  Consensus,
  Enrichment,
  EnrichmentQueueStore,
  FetchText,
  Observation,
  ObservationSource,
  ProcessReport,
} from './enrich'
