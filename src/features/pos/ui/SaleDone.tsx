'use client'

import type { PaymentMethod } from '@/domain'
import { toRoute } from '@/shared/routes'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Button } from '@cbrl/design'
import { CircleCheck } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

export type Completed = {
  orderId: string | null
  clientRef: string
  totalCents: number
  method: PaymentMethod
  split: boolean
  changeCents: number
}

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  pix: 'PIX',
  debit_card: 'Débito',
  credit_card: 'Crédito',
}

export function SaleDone({
  completed,
  onNext,
  onUndo,
}: {
  completed: Completed
  onNext: () => void
  onUndo: () => void
}) {
  const [confirmUndo, setConfirmUndo] = useState(false)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="bg-success-muted text-success flex size-16 items-center justify-center rounded-full">
        <CircleCheck aria-hidden="true" className="size-8" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">
          {completed.orderId === null ? 'Venda guardada' : 'Venda concluída'}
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
      <p className="text-muted-foreground text-sm">
        Bipe o próximo produto para começar outra venda.
      </p>
      {completed.orderId === null ? (
        <>
          <p className="text-muted-foreground max-w-xs text-sm">
            Sem internet agora. A venda será registrada sozinha quando a conexão voltar, e a nota
            poderá ser emitida em seguida.
          </p>
          <Button
            type="button"
            size="sm"
            variant={confirmUndo ? 'destructive' : 'ghost'}
            onClick={() => (confirmUndo ? onUndo() : setConfirmUndo(true))}
          >
            {confirmUndo ? 'Confirmar: desfazer venda' : 'Desfazer venda'}
          </Button>
        </>
      ) : (
        <Button asChild variant="outline" size="sm" onClick={onNext}>
          <Link href={toRoute(`/orders/${completed.orderId}`)}>Ver venda e emitir nota</Link>
        </Button>
      )}
    </div>
  )
}
