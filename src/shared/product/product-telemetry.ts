import { logger } from '@cbrl/log'
import 'server-only'

export type ProductTelemetryName = 'product_lookup' | 'product_search'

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

type ProductTelemetryEntry =
  | ({ event: 'product_lookup' } & ProductLookupPayload)
  | ({ event: 'product_search' } & ProductSearchPayload)

/** @remarks Product-base telemetry as a structured log line. */
export function logProductTelemetry(entry: ProductTelemetryEntry): void {
  logger.info('product telemetry', { scope: 'logProductTelemetry', ...entry })
}
