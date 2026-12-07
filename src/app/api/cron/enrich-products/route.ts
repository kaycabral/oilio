import { renameScanPlaceholders } from '@/features/catalog/adapters/rename-placeholders'
import { SupabaseEnrichmentStore, createFetchText, processEnrichmentQueue } from '@/product'
import { isAuthorizedCron } from '@/shared/cron-auth'
import { serviceDb } from '@/shared/db/service'
import { logger, withRequestContext } from '@cbrl/log'
import { NextResponse } from 'next/server'

export const maxDuration = 300

const BATCH_LIMIT = 40
const SINGLE_LIMIT = 1
const BUDGET_MS = 240_000

async function handler(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const gtin14 = new URL(request.url).searchParams.get('gtin14') ?? undefined
  try {
    const db = serviceDb()
    const report = await processEnrichmentQueue(
      new SupabaseEnrichmentStore(db),
      createFetchText(),
      {
        limit: gtin14 === undefined ? BATCH_LIMIT : SINGLE_LIMIT,
        deadline: Date.now() + BUDGET_MS,
        ...(gtin14 === undefined ? {} : { gtin14 }),
      },
    )
    await renameScanPlaceholders(db, report.renamed)
    return NextResponse.json({
      ok: true,
      processed: report.processed,
      renamed: report.renamed.length,
    })
  } catch (err) {
    logger.error('product enrichment failed', { scope: 'enrich-products', err })
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}

export const GET = withRequestContext(handler)
export const POST = withRequestContext(handler)
