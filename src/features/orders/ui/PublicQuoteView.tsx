import { computeItemLineTotal, formatQuantityWithUnit } from '@/domain'
import {
  discountLine,
  publicQuoteTotals,
  QUOTE_DISCLAIMER,
  type PublicQuote,
} from '@/features/orders/core/quote'
import { PrintQuoteButton } from '@/features/orders/ui/PrintQuoteButton'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Badge, Typography } from '@cbrl/design'

const dateFmt = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'long',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
})

function place(quote: PublicQuote): string {
  const cityState = [quote.city, quote.state].filter(Boolean).join(' – ')
  return [quote.unitName, cityState].filter(Boolean).join(' · ')
}

export function PublicQuoteView({ quote }: { quote: PublicQuote }) {
  const totals = publicQuoteTotals(quote)
  const discount = discountLine(totals.discountCents, quote.discountPercent)
  const issuedAt = dateFmt.format(new Date(quote.sentAt ?? quote.createdAt))

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10 print:py-0">
      <header className="flex flex-col gap-1">
        <Typography variant="muted">{place(quote)}</Typography>
        <Typography variant="h1" className="text-2xl">
          {quote.storeName}
        </Typography>
        <div className="flex flex-wrap items-center gap-2">
          <Typography variant="lead" className="text-base">
            Orçamento #{quote.number}
          </Typography>
          {quote.status === 'closed' ? <Badge variant="secondary">Venda concluída</Badge> : null}
        </div>
        <Typography variant="muted">Emitido em {issuedAt}</Typography>
      </header>

      <section aria-label="Itens" className="border-border rounded-lg border">
        <ul className="divide-border divide-y">
          {quote.items.map((item, index) => (
            <li
              key={`${index}-${item.name}`}
              className="flex items-start justify-between gap-4 p-4"
            >
              <div className="min-w-0">
                <p className="text-ui font-medium">{item.name}</p>
                <p className="text-muted-foreground text-ui tabular-nums">
                  {formatQuantityWithUnit(item.quantity, item.measureUnit)} ×{' '}
                  {formatBRLFromCents(item.unitPriceCents)}
                </p>
              </div>
              <p className="text-ui shrink-0 font-medium tabular-nums">
                {formatBRLFromCents(computeItemLineTotal(item))}
              </p>
            </li>
          ))}
        </ul>
        <dl className="border-border text-ui grid gap-1 border-t p-4">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{formatBRLFromCents(totals.subtotalCents)}</dd>
          </div>
          {discount ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{discount.split(':')[0]}</dt>
              <dd className="tabular-nums">- {formatBRLFromCents(totals.discountCents)}</dd>
            </div>
          ) : null}
          <div className="border-border text-body mt-1 flex justify-between border-t pt-2 font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatBRLFromCents(totals.totalCents)}</dd>
          </div>
        </dl>
      </section>

      <Typography variant="muted">{QUOTE_DISCLAIMER}</Typography>
      <div className="print:hidden">
        <PrintQuoteButton />
      </div>
    </main>
  )
}
