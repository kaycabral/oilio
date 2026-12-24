import type { Membership } from '@/domain'
import { isCompanyUnitFiscal, ProductFiscal } from '@/domain'
import type { StRule } from '@/domain/utils/icms-st'
import {
  reviewCatalogTaxes,
  taxReviewScope,
  type TaxReviewItem,
  type TaxReviewRow,
} from '@/features/catalog/core/tax-review'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import 'server-only'

const PAGE_SIZE = 1000

export type TaxReviewContext =
  | { status: 'no-unit' }
  | { status: 'unsupported'; reason: string }
  | { status: 'ready'; uf: string; rules: StRule[]; on: string }

export function today(): string {
  return new Date().toISOString().slice(0, 10)
}

export async function loadStRules(): Promise<StRule[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('fiscal_st_rules')
      .select('uf, segment, cest, ncm_prefixes, description, valid_from, valid_to')
      .range(0, 4999),
  )
  return rows.map((row) => ({
    uf: row.uf,
    segment: row.segment,
    cest: row.cest,
    ncmPrefixes: row.ncm_prefixes,
    description: row.description,
    validFrom: row.valid_from,
    validTo: row.valid_to,
  }))
}

export async function loadTaxContext(membership: Membership): Promise<TaxReviewContext> {
  const { units, activeUnitId } = await resolveActiveUnit(membership)
  const unit = units.find((candidate) => candidate.id === activeUnitId)
  if (!unit) return { status: 'no-unit' }
  const rules = await loadStRules()
  const scope = taxReviewScope(
    {
      state: unit.address?.state ?? null,
      regime: isCompanyUnitFiscal(unit.fiscal) ? unit.fiscal.companyProfile.taxRegime : null,
    },
    rules,
  )
  if (!scope.ok) return { status: 'unsupported', reason: scope.reason }
  return { status: 'ready', uf: scope.uf, rules, on: today() }
}

async function loadProducts(orgId: string): Promise<TaxReviewItem[]> {
  const db = await sessionDb()
  const items: TaxReviewItem[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const rows = must(
      await db
        .from('catalog_items')
        .select('id, code, name, ncm, cest, fiscal, active')
        .eq('org_id', orgId)
        .eq('kind', 'product')
        .is('archived_at', null)
        .not('ncm', 'is', null)
        .order('code')
        .order('id')
        .range(from, from + PAGE_SIZE - 1),
    )
    for (const row of rows) {
      const fiscal = ProductFiscal.safeParse(row.fiscal)
      items.push({
        id: row.id,
        code: row.code ?? '',
        name: row.name,
        ncm: row.ncm,
        cest: row.cest,
        fiscal: fiscal.success ? fiscal.data : null,
        active: row.active,
      })
    }
    if (rows.length < PAGE_SIZE) return items
  }
}

export async function loadTaxReviewRows(
  orgId: string,
  context: Extract<TaxReviewContext, { status: 'ready' }>,
): Promise<TaxReviewRow[]> {
  return reviewCatalogTaxes(await loadProducts(orgId), context.uf, context.rules, context.on)
}
