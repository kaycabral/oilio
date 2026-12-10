import { lookupByGtin, validateGtin } from '@/product'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { resolveBaseUrl } from '@/shared/site-url'
import { logger } from '@cbrl/log'
import { after } from 'next/server'
import 'server-only'
import { getProductSource } from './product-source'
import { logProductTelemetry } from './product-telemetry'

const WELL_NAMED_SCORE = 75

export type KnownProduct = { readonly name: string; readonly wellNamed: boolean }

/** @remarks The shared base's name for a GTIN, and whether enrichment already settled it. */
export async function knownProduct(gtin14: string): Promise<KnownProduct | null> {
  const startedAt = Date.now()
  const result = await lookupByGtin(await getProductSource(), gtin14)
  logProductTelemetry({
    event: 'product_lookup',
    gtin14,
    result: result.kind === 'hit' ? 'hit' : 'miss',
    ...(result.kind === 'hit' ? { source: result.product.source } : {}),
    latencyMs: Date.now() - startedAt,
  })
  if (result.kind !== 'hit') return null
  const db = await sessionDb()
  const row = must(
    await db.from('products').select('name_score').eq('gtin14', gtin14).maybeSingle(),
  )
  return { name: result.product.name, wellNamed: (row?.name_score ?? 0) >= WELL_NAMED_SCORE }
}

/** @remarks Queues a GTIN for enrichment and nudges the worker; the daily cron covers a missed nudge. */
export async function requestProductEnrichment(orgId: string, gtin14: string): Promise<void> {
  const db = await sessionDb()
  const queued = must(
    await db.rpc('request_product_enrichment', { p_org_id: orgId, p_gtin14: gtin14 }),
  )
  const secret = process.env.CRON_SECRET
  if (!queued || !secret) return
  const baseUrl = await resolveBaseUrl()
  after(async () => {
    try {
      await fetch(`${baseUrl}/api/cron/enrich-products?gtin14=${gtin14}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${secret}` },
      })
    } catch (err) {
      logger.warn('enrichment trigger failed; the daily cron retries', {
        scope: 'requestProductEnrichment',
        err,
      })
    }
  })
}

/**
 * @remarks The GTIN a catalog product keeps, from the code typed in the form: `null`
 * when there is no valid code. A code the shared base does not know yet, or knows
 * by a weak name, is queued for enrichment; the org never writes the base (#242).
 */
export async function catalogGtinFor(orgId: string, rawGtin: string): Promise<string | null> {
  const validated = validateGtin(rawGtin)
  if (validated.kind === 'rejected') return null
  const { gtin14 } = validated
  try {
    const known = await knownProduct(gtin14)
    if (known === null || !known.wellNamed) await requestProductEnrichment(orgId, gtin14)
  } catch (err) {
    logger.warn('product base unavailable; the item keeps its gtin', {
      scope: 'catalogGtinFor',
      err,
    })
  }
  return gtin14
}
