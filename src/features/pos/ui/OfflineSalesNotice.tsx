'use client'

import type { OfflineSale } from '@/features/pos/core/offline-sales'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Button } from '@cbrl/design'
import { CircleAlert, CloudOff, RefreshCw } from 'lucide-react'
import { useState } from 'react'

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

function salesLabel(count: number): string {
  return count === 1 ? '1 venda' : `${count} vendas`
}

export function OfflineSalesNotice({
  online,
  waiting,
  rejected,
  onRetry,
  onDiscard,
  onUndo,
}: {
  online: boolean
  waiting: readonly OfflineSale[]
  rejected: readonly OfflineSale[]
  onRetry: (clientRef: string) => void
  onDiscard: (clientRef: string) => void
  onUndo: (clientRef: string) => void
}) {
  if (online && waiting.length === 0 && rejected.length === 0) return null
  return (
    <div className="flex flex-col gap-2 px-4 pt-3 sm:px-6">
      <ConnectionLine online={online} waitingCount={waiting.length} />
      {waiting.length > 0 ? <WaitingSales sales={waiting} onUndo={onUndo} /> : null}
      {rejected.map((sale) => (
        <RejectedSale key={sale.clientRef} sale={sale} onRetry={onRetry} onDiscard={onDiscard} />
      ))}
    </div>
  )
}

function ConnectionLine({ online, waitingCount }: { online: boolean; waitingCount: number }) {
  if (!online) {
    return (
      <p
        role="status"
        className="bg-warning-muted text-warning-muted-foreground flex items-start gap-2 rounded-xl px-3 py-2 text-sm"
      >
        <CloudOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          Sem internet. Pode continuar vendendo: as vendas ficam guardadas neste aparelho e são
          enviadas sozinhas quando a conexão voltar.
          {waitingCount > 0 ? ` ${salesLabel(waitingCount)} aguardando envio.` : ''}
        </span>
      </p>
    )
  }
  if (waitingCount === 0) return null
  return (
    <p role="status" className="bg-info-muted flex items-center gap-2 rounded-xl px-3 py-2 text-sm">
      <RefreshCw aria-hidden="true" className="size-4 shrink-0 animate-spin" />
      Enviando {salesLabel(waitingCount)} feitas sem internet…
    </p>
  )
}

function RejectedSale({
  sale,
  onRetry,
  onDiscard,
}: {
  sale: OfflineSale
  onRetry: (clientRef: string) => void
  onDiscard: (clientRef: string) => void
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div
      role="alert"
      className="border-destructive/40 flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm"
    >
      <CircleAlert aria-hidden="true" className="text-destructive size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        {sale.voided ? 'Desfazer a venda' : 'Venda'} de {formatBRLFromCents(sale.totalCents)} das{' '}
        {timeOf(sale.soldAt)} não {sale.voided ? 'foi concluído' : 'foi registrada'}:{' '}
        {sale.rejection}
      </span>
      <Button type="button" size="sm" variant="outline" onClick={() => onRetry(sale.clientRef)}>
        Tentar de novo
      </Button>
      {confirming ? (
        <Button
          type="button"
          size="sm"
          variant="destructive"
          onClick={() => onDiscard(sale.clientRef)}
        >
          Confirmar descarte
        </Button>
      ) : (
        <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(true)}>
          Descartar
        </Button>
      )}
    </div>
  )
}

function WaitingSales({
  sales,
  onUndo,
}: {
  sales: readonly OfflineSale[]
  onUndo: (clientRef: string) => void
}) {
  return (
    <details className="text-sm">
      <summary className="text-muted-foreground cursor-pointer">
        Ver vendas aguardando envio
      </summary>
      <ul aria-label="Vendas aguardando envio" className="mt-1 flex flex-col gap-1">
        {sales.map((sale) => (
          <WaitingSale key={sale.clientRef} sale={sale} onUndo={onUndo} />
        ))}
      </ul>
    </details>
  )
}

function WaitingSale({ sale, onUndo }: { sale: OfflineSale; onUndo: (clientRef: string) => void }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="flex items-center justify-between gap-2">
      <span className="tabular-nums">
        {timeOf(sale.soldAt)} · {formatBRLFromCents(sale.totalCents)}
      </span>
      <Button
        type="button"
        size="sm"
        variant={confirming ? 'destructive' : 'ghost'}
        onClick={() => (confirming ? onUndo(sale.clientRef) : setConfirming(true))}
      >
        {confirming ? 'Confirmar: desfazer' : 'Desfazer'}
      </Button>
    </li>
  )
}
