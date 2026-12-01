import { logger } from '@cbrl/log'
import 'server-only'

export type ProductTelemetryName =
  'product_lookup' | 'product_search' | 'product_autocontributed' | 'product_contribution_deferred'

export type ProductLookupPayload = {
  readonly gtin14: string
  readonly result: 'hit' | 'miss'
  readonly source?: string
  readonly latencyMs: number
}

export type ProductSearchPayload = {
  readonly queryLen: number
  readonly resultCount: number
  readonly latencyMs: number
}

export type ProductAutocontributedPayload = {
  readonly gtin14: string
  readonly source: 'org-contributed'
}

export type ProductContributionDeferredPayload = {
  readonly gtin14: string
  readonly reason: 'unavailable' | 'timeout'
}

type ProductTelemetryEntry =
  | ({ event: 'product_lookup' } & ProductLookupPayload)
  | ({ event: 'product_search' } & ProductSearchPayload)
  | ({ event: 'product_autocontributed' } & ProductAutocontributedPayload)
  | ({ event: 'product_contribution_deferred' } & ProductContributionDeferredPayload)

/** @remarks Product-base telemetry as a structured log line. */
export function logProductTelemetry(entry: ProductTelemetryEntry): void {
  logger.info('product telemetry', { scope: 'logProductTelemetry', ...entry })
}
