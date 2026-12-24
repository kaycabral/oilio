import type { ProductFiscal, TaxRegime } from '@/domain'
import { classifyIcms, type IcmsClassification, type StRule } from '@/domain/utils/icms-st'

export type TaxReviewItem = {
  id: string
  code: string
  name: string
  ncm: string | null
  cest: string | null
  fiscal: ProductFiscal | null
  active: boolean
}

export type TaxReviewRow = {
  item: TaxReviewItem
  classification: IcmsClassification
  changed: boolean
}

export type IcmsChange = {
  id: string
  cfop: string
  csosn: string
  cest: string | null
  expectedFiscal: ProductFiscal | null
  expectedCest: string | null
}

export type TaxReviewScope = { ok: true; uf: string } | { ok: false; reason: string }

export type TaxReviewSummary = { st: number; normal: number; review: number; changes: number }

const CSOSN_REGIMES: readonly TaxRegime[] = ['simples_nacional', 'mei']

export function taxReviewScope(
  unit: { state: string | null; regime: TaxRegime | null },
  rules: readonly StRule[],
): TaxReviewScope {
  if (unit.regime === null || !CSOSN_REGIMES.includes(unit.regime)) {
    return { ok: false, reason: 'A sugestão de tributação vale para o Simples Nacional e o MEI.' }
  }
  const uf = (unit.state ?? '').trim().toUpperCase()
  if (!rules.some((rule) => rule.uf === uf)) {
    return {
      ok: false,
      reason: `Ainda não temos a lista de substituição tributária de ${uf || 'sua UF'}.`,
    }
  }
  return { ok: true, uf }
}

export function classifyItem(
  item: Pick<TaxReviewItem, 'ncm' | 'cest' | 'name'>,
  uf: string,
  rules: readonly StRule[],
  on: string,
): IcmsClassification {
  return classifyIcms({
    uf,
    regime: 'simples',
    operation: 'internal-sale',
    ncm: item.ncm,
    cest: item.cest,
    description: item.name,
    rules,
    on,
  })
}

function differs(item: TaxReviewItem, classification: IcmsClassification): boolean {
  if (classification.status === 'review') return false
  return (
    item.fiscal?.cfop !== classification.cfop ||
    item.fiscal?.icms?.code !== classification.csosn ||
    (item.cest ?? null) !== classification.cest
  )
}

export function reviewCatalogTaxes(
  items: readonly TaxReviewItem[],
  uf: string,
  rules: readonly StRule[],
  on: string,
): TaxReviewRow[] {
  return items.map((item) => {
    const classification = classifyItem(item, uf, rules, on)
    return { item, classification, changed: differs(item, classification) }
  })
}

export function icmsChanges(rows: readonly TaxReviewRow[]): IcmsChange[] {
  return rows.flatMap(({ item, classification, changed }) =>
    changed && classification.cfop !== null && classification.csosn !== null
      ? [
          {
            id: item.id,
            cfop: classification.cfop,
            csosn: classification.csosn,
            cest: classification.cest,
            expectedFiscal: item.fiscal,
            expectedCest: item.cest,
          },
        ]
      : [],
  )
}

export function summarizeTaxReview(rows: readonly TaxReviewRow[]): TaxReviewSummary {
  return rows.reduce<TaxReviewSummary>(
    (sum, row) => ({
      ...sum,
      [row.classification.status]: sum[row.classification.status] + 1,
      changes: sum.changes + (row.changed ? 1 : 0),
    }),
    { st: 0, normal: 0, review: 0, changes: 0 },
  )
}

export function formatCest(cest: string | null): string {
  if (!cest || cest.length !== 7) return cest ?? '—'
  return `${cest.slice(0, 2)}.${cest.slice(2, 5)}.${cest.slice(5)}`
}

export function taxApplySummary(applied: number, requested: number): string {
  if (requested === 0) return 'Nada a alterar: a tributação já segue a sugestão.'
  const skipped = requested - applied
  const base = applied === 1 ? '1 produto atualizado.' : `${applied} produtos atualizados.`
  return skipped > 0 ? `${base} ${skipped} mudaram desde a revisão e ficaram como estavam.` : base
}
