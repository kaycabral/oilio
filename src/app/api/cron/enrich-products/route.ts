import { renameScanPlaceholders } from '@/features/catalog/adapters/rename-placeholders'
import { isAuthorizedCron } from '@/shared/cron-auth'
import { serviceDb } from '@/shared/db/service'
import { logger, withRequestContext } from '@cbrl/log'
import { NextResponse } from 'next/server'

export const maxDuration = 300

const BUDGET_MS = 240_000
const TOKEN_HEADER = 'x-oilio-enrich-token'

type Renamed = { readonly gtin14: string; readonly name: string }

function isRenamed(value: unknown): value is Renamed {
  return (
    typeof value === 'object' &&
    value !== null &&
    'gtin14' in value &&
    'name' in value &&
    typeof value.gtin14 === 'string' &&
    typeof value.name === 'string'
  )
}

async function callEnrichment(
  url: string,
  token: string,
  gtin14: string | undefined,
): Promise<{ processed: number; renamed: Renamed[] }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { [TOKEN_HEADER]: token, 'content-type': 'application/json' },
    body: JSON.stringify(gtin14 === undefined ? {} : { gtin14 }),
  })
  if (!response.ok) throw new Error(`enrichment answered ${response.status}`)
  const body: unknown = await response.json()
  if (typeof body !== 'object' || body === null) return { processed: 0, renamed: [] }
  const processed = 'processed' in body && typeof body.processed === 'number' ? body.processed : 0
  const renamed = 'renamed' in body && Array.isArray(body.renamed) ? body.renamed : []
  return { processed, renamed: renamed.filter(isRenamed) }
}

/**
 * @remarks Product enrichment runs in a private service; this route only starts it
 * (one GTIN, or the due queue until the time budget) and renames the scanned
 * placeholders it reports.
 */
async function handler(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const url = process.env.PRODUCT_ENRICH_URL
  const token = process.env.PRODUCT_ENRICH_TOKEN
  if (!url || !token) return NextResponse.json({ ok: false, skipped: true })

  const gtin14 = new URL(request.url).searchParams.get('gtin14') ?? undefined
  const deadline = Date.now() + BUDGET_MS
  let processed = 0
  let renamed = 0
  try {
    do {
      const report = await callEnrichment(url, token, gtin14)
      await renameScanPlaceholders(serviceDb(), report.renamed)
      processed += report.processed
      renamed += report.renamed.length
      if (report.processed === 0) break
    } while (gtin14 === undefined && Date.now() < deadline)
    return NextResponse.json({ ok: true, processed, renamed })
  } catch (err) {
    logger.error('product enrichment failed', { scope: 'enrich-products', err })
    return NextResponse.json({ ok: false }, { status: 502 })
  }
}

export const GET = withRequestContext(handler)
export const POST = withRequestContext(handler)
