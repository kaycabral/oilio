import 'server-only'

import {
  CatalogImportSummary,
  CatalogPlanEntry,
  type CatalogBranch,
} from '@/features/data-import/core/catalog-review'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { z } from 'zod'

export type CustomerImportSummary = {
  total: number
  create: number
  fill: number
  link: number
  unchanged: number
  overQuota: number
  createLimit: number | null
  skipped: { no_name: number; no_whatsapp: number; shared_whatsapp: number; duplicate: number }
}

export type ImportFailure = 'session_expired' | 'unavailable' | 'expired'

export type ImportEntity = 'customers' | 'catalog'

export type CatalogPreview = {
  status: 'preview'
  entity: 'catalog'
  importId: string
  branches: CatalogBranch[]
  plan: CatalogPlanEntry[]
}

export type OpenImport =
  | {
      status: 'reading'
      entity: ImportEntity
      importId: string
      done: number
      total: number | null
    }
  | { status: 'preview'; entity: 'customers'; importId: string; summary: CustomerImportSummary }
  | CatalogPreview
  | { status: 'failed'; entity: ImportEntity; importId: string; failure: ImportFailure }

const Summary = z.object({
  total: z.number(),
  create: z.number(),
  fill: z.number(),
  link: z.number(),
  unchanged: z.number(),
  overQuota: z.number(),
  createLimit: z.number().nullable(),
  skipped: z.object({
    no_name: z.number(),
    no_whatsapp: z.number(),
    shared_whatsapp: z.number(),
    duplicate: z.number(),
  }),
}) satisfies z.ZodType<CustomerImportSummary>

const Failure = z.enum(['session_expired', 'unavailable', 'expired'])

type ImportRow = {
  id: string
  entity: string
  status: string
  plan: unknown
  summary: unknown
  details_done: number
  details_total: number | null
  failure: string | null
}

const COLUMNS = 'id, entity, status, plan, summary, details_done, details_total, failure'

const Plan = z.array(CatalogPlanEntry)
function entityOf(row: ImportRow): ImportEntity {
  return row.entity === 'catalog' ? 'catalog' : 'customers'
}

function toCatalogPreview(row: ImportRow): CatalogPreview | null {
  const plan = Plan.safeParse(row.plan)
  const summary = CatalogImportSummary.safeParse(row.summary)
  if (!plan.success || !summary.success) return null
  return {
    status: 'preview',
    entity: 'catalog',
    importId: row.id,
    branches: summary.data.branches,
    plan: plan.data,
  }
}

function toOpenImport(row: ImportRow): OpenImport | null {
  const entity = entityOf(row)
  if (row.status === 'reading') {
    return {
      status: 'reading',
      entity,
      importId: row.id,
      done: row.details_done,
      total: row.details_total,
    }
  }
  if (row.status === 'preview') {
    if (entity === 'catalog') return toCatalogPreview(row)
    const summary = Summary.safeParse(row.summary)
    return summary.success
      ? { status: 'preview', entity, importId: row.id, summary: summary.data }
      : null
  }
  if (row.status === 'failed') {
    const failure = Failure.safeParse(row.failure)
    return {
      status: 'failed',
      entity,
      importId: row.id,
      failure: failure.success ? failure.data : 'unavailable',
    }
  }
  return null
}

export async function readImport(orgId: string, importId: string): Promise<OpenImport | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('data_imports')
      .select(COLUMNS)
      .eq('org_id', orgId)
      .eq('id', importId)
      .maybeSingle(),
  )
  return row ? toOpenImport(row) : null
}

export async function loadOpenImport(orgId: string): Promise<OpenImport | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('data_imports')
      .select(COLUMNS)
      .eq('org_id', orgId)
      .in('status', ['reading', 'preview'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  )
  return row ? toOpenImport(row) : null
}
