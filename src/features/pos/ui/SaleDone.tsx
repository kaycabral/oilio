'use client'

import type { PaymentMethod } from '@/domain'
import {
  hasLiveInvoice,
  isPrintable,
  type PosInvoiceOutcome,
} from '@/features/pos/core/sale-invoice'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Button, cn, Spinner } from '@cbrl/design'
import { CircleAlert, CircleCheck, Printer } from 'lucide-react'
import { useState } from 'react'

export type Completed = {
  orderId: string | null
  clientRef: string
  totalCents: number
  method: PaymentMethod
  split: boolean
  changeCents: number
  buyerTaxId?: string
}

export type SaleInvoiceState =
  { readonly kind: 'none' } | { readonly kind: 'issuing' } | PosInvoiceOutcome

export type SaleDoneNfce = { readonly enabled: boolean; readonly autoIssue: boolean }

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  pix: 'PIX',
  debit_card: 'Débito',
  credit_card: 'Crédito',
}

export function SaleDone({
  completed,
  nfce,
  invoice,
  onIssue,
  onPrint,
  onPrintReceipt,
  onOpenSale,
  onNext,
  onUndo,
}: {
  completed: Completed
  nfce: SaleDoneNfce
  invoice: SaleInvoiceState
  onIssue: () => void
  onPrint: (documentId: string) => void
  onPrintReceipt: (orderId: string) => void
  onOpenSale: (orderId: string) => void
  onNext: () => void
  onUndo: () => void
}) {
  const recorded = completed.orderId

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="bg-success-muted text-success flex size-16 items-center justify-center rounded-full">
        <CircleCheck aria-hidden="true" className="size-8" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">
          {recorded === null ? 'Venda guardada' : 'Venda concluída'}
        </h2>
        <p className="text-muted-foreground tabular-nums">
          {formatBRLFromCents(completed.totalCents)} ·{' '}
          {completed.split ? 'Pagamento dividido' : METHOD_LABEL[completed.method]}
        </p>
      </div>
      {completed.changeCents > 0 ? (
        <div className="bg-success-muted text-success-muted-foreground rounded-2xl px-6 py-3">
          <p className="text-sm">Troco</p>
          <p className="text-4xl font-semibold tabular-nums">
            {formatBRLFromCents(completed.changeCents)}
          </p>
        </div>
      ) : null}
      <InvoiceStatus invoice={invoice} />
      {recorded === null ? (
        <OfflineActions autoIssue={nfce.autoIssue} onNext={onNext} onUndo={onUndo} />
      ) : (
        <RecordedActions
          orderId={recorded}
          nfce={nfce}
          invoice={invoice}
          onIssue={onIssue}
          onPrint={onPrint}
          onPrintReceipt={onPrintReceipt}
          onOpenSale={onOpenSale}
          onNext={onNext}
        />
      )}
      <p className="text-muted-foreground text-sm">
        Ou bipe o próximo produto para começar outra venda.
      </p>
    </div>
  )
}

function OfflineActions({
  autoIssue,
  onNext,
  onUndo,
}: {
  autoIssue: boolean
  onNext: () => void
  onUndo: () => void
}) {
  const [confirmUndo, setConfirmUndo] = useState(false)
  return (
    <>
      <p className="text-muted-foreground max-w-xs text-sm">
        {autoIssue
          ? 'Sem internet agora. A venda será registrada sozinha quando a conexão voltar, e a nota sai em seguida.'
          : 'Sem internet agora. A venda será registrada sozinha quando a conexão voltar, e a nota poderá ser emitida em seguida.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={onNext}>
          Próxima venda
        </Button>
        <Button
          type="button"
          variant={confirmUndo ? 'destructive' : 'ghost'}
          onClick={() => (confirmUndo ? onUndo() : setConfirmUndo(true))}
        >
          {confirmUndo ? 'Confirmar: desfazer venda' : 'Desfazer venda'}
        </Button>
      </div>
    </>
  )
}

function RecordedActions({
  orderId,
  nfce,
  invoice,
  onIssue,
  onPrint,
  onPrintReceipt,
  onOpenSale,
  onNext,
}: {
  orderId: string
  nfce: SaleDoneNfce
  invoice: SaleInvoiceState
  onIssue: () => void
  onPrint: (documentId: string) => void
  onPrintReceipt: (orderId: string) => void
  onOpenSale: (orderId: string) => void
  onNext: () => void
}) {
  const issued = invoice.kind === 'issued' || invoice.kind === 'failed' ? invoice.invoice : null
  const printable = isPrintable(issued) ? issued : null
  const canIssue =
    nfce.enabled && !nfce.autoIssue && invoice.kind !== 'issuing' && !hasLiveInvoice(issued)
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {printable ? (
        <Button
          type="button"
          size="lg"
          onClick={() => {
            onPrint(printable.documentId)
            onNext()
          }}
        >
          <Printer aria-hidden="true" />
          Imprimir e próxima venda
        </Button>
      ) : null}
      {canIssue ? (
        <Button type="button" size="lg" variant="outline" onClick={onIssue}>
          Emitir NFC-e
        </Button>
      ) : null}
      {printable || invoice.kind === 'issuing' ? null : (
        <Button type="button" size="lg" variant="outline" onClick={() => onPrintReceipt(orderId)}>
          <Printer aria-hidden="true" />
          Imprimir recibo
        </Button>
      )}
      <Button
        type="button"
        size="lg"
        variant={printable || canIssue ? 'ghost' : 'default'}
        onClick={onNext}
      >
        Próxima venda
      </Button>
      {invoice.kind === 'failed' ? (
        <Button type="button" size="lg" variant="ghost" onClick={() => onOpenSale(orderId)}>
          Ver venda
        </Button>
      ) : null}
    </div>
  )
}

function InvoiceStatus({ invoice }: { invoice: SaleInvoiceState }) {
  if (invoice.kind === 'none') return null
  if (invoice.kind === 'issuing') {
    return (
      <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
        <Spinner aria-hidden="true" className="size-4" />
        Emitindo a NFC-e…
      </p>
    )
  }
  const failed = invoice.kind === 'failed'
  const Icon = failed ? CircleAlert : CircleCheck
  return (
    <p
      role={failed ? 'alert' : 'status'}
      className={cn(
        'flex max-w-sm items-start gap-2 text-left text-sm',
        failed ? 'text-warning-muted-foreground' : 'text-success-muted-foreground',
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {invoice.message}
    </p>
  )
}
