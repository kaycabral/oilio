import { logger } from '@cbrl/log'
import 'server-only'

export type ProductEventName =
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

type ProductEventPayload =
  | ({ event: 'product_lookup' } & ProductLookupPayload)
  | ({ event: 'product_search' } & ProductSearchPayload)
  | ({ event: 'product_autocontributed' } & ProductAutocontributedPayload)
  | ({ event: 'product_contribution_deferred' } & ProductContributionDeferredPayload)

function columnsFor(event: ProductEventPayload): {
  gtin14: string | null
  result: string | null
  source: string | null
  latencyMs: number | null
  queryLen: number | null
  resultCount: number | null
  reason: string | null
} {
  const base = {
    gtin14: null as string | null,
    result: null as string | null,
    source: null as string | null,
    latencyMs: null as number | null,
    queryLen: null as number | null,
    resultCount: null as number | null,
    reason: null as string | null,
  }
  switch (event.event) {
    case 'product_lookup':
      return {
        ...base,
        gtin14: event.gtin14,
        result: event.result,
        source: event.source ?? null,
        latencyMs: event.latencyMs,
      }
    case 'product_search':
      return {
        ...base,
        queryLen: event.queryLen,
        resultCount: event.resultCount,
        latencyMs: event.latencyMs,
      }
    case 'product_autocontributed':
      return { ...base, gtin14: event.gtin14, source: event.source }
    case 'product_contribution_deferred':
      return { ...base, gtin14: event.gtin14, reason: event.reason }
  }
}

/** @remarks Product-base telemetry as a structured log line (no table since the event store was removed). */
export function emitProductEvent(event: ProductEventPayload): Promise<void> {
  logger.info('product event', {
    scope: 'emitProductEvent',
    event: event.event,
    ...columnsFor(event),
  })
  return Promise.resolve()
}
