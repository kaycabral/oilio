'use client'

import {
  applyTaxReview,
  type TaxReviewActionState,
} from '@/features/catalog/adapters/tax-review.actions'
import {
  formatCest,
  summarizeTaxReview,
  type TaxReviewRow,
} from '@/features/catalog/core/tax-review'
import { Badge, SubmitButton } from '@cbrl/design'
import { useActionState } from 'react'

const INITIAL: TaxReviewActionState = { ok: false }

const STATUS = {
  st: { label: 'ST', tone: 'neutral' },
  normal: { label: 'Tributado no Simples', tone: 'neutral' },
  review: { label: 'Revisar', tone: 'warning' },
} as const

function codes(
  cfop: string | null | undefined,
  csosn: string | null | undefined,
  cest: string | null,
) {
  return `CFOP ${cfop ?? '—'} · CSOSN ${csosn ?? '—'} · CEST ${formatCest(cest)}`
}

function Row({ row }: { row: TaxReviewRow }) {
  const { item, classification } = row
  const status = STATUS[classification.status]
  return (
    <li className="flex flex-col gap-1 p-3" aria-label={item.name}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{item.name}</span>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <span className="text-caption text-muted-foreground">
        {`Código ${item.code} · NCM ${item.ncm ?? '—'}${item.active ? '' : ' · inativo'}`}
      </span>
      <span className="text-caption">
        Atual: {codes(item.fiscal?.cfop, item.fiscal?.icms?.code, item.cest)}
      </span>
      {classification.status === 'review' ? (
        <span className="text-caption text-muted-foreground">{classification.reason}</span>
      ) : (
        <span className="text-caption">
          Sugerido: {codes(classification.cfop, classification.csosn, classification.cest)}
        </span>
      )}
    </li>
  )
}

export function TaxReviewPanel({ uf, rows }: { uf: string; rows: TaxReviewRow[] }) {
  const [state, action] = useActionState(applyTaxReview, INITIAL)
  const summary = summarizeTaxReview(rows)
  const changed = rows.filter((row) => row.changed)
  const review = rows.filter((row) => row.classification.status === 'review')
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">
        {`Venda interna em ${uf} pelo Simples Nacional: produto na lista de substituição tributária sai com CFOP 5405, CSOSN 500 e o CEST da lista; fora dela, CFOP 5102 e CSOSN 102. Confira com a contabilidade antes de aplicar.`}
      </p>
      <p role="status">
        {`${summary.st} na ST, ${summary.normal} tributados no Simples, ${summary.review} para revisar. ${summary.changes} com tributação diferente da sugerida.`}
      </p>
      <form action={action} className="flex flex-wrap items-center gap-2">
        <SubmitButton disabled={changed.length === 0} pendingLabel="Aplicando…">
          {`Aplicar ${changed.length} sugestões`}
        </SubmitButton>
        <span className="text-caption text-muted-foreground" role="status">
          {state.error ?? state.message ?? ''}
        </span>
      </form>
      {review.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label="Para revisar">
          <h2 className="font-medium">Para revisar</h2>
          <ul className="divide-y rounded-md border">
            {review.map((row) => (
              <Row key={row.item.id} row={row} />
            ))}
          </ul>
        </section>
      ) : null}
      {changed.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label="Sugestões">
          <h2 className="font-medium">Sugestões</h2>
          <ul className="divide-y rounded-md border">
            {changed.map((row) => (
              <Row key={row.item.id} row={row} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
