'use client'

import type { FiscalDocument } from '@/domain'
import { contingencyDeadline, formatDeadline } from '@/features/fiscal/core/nfce-contingency'

export function ContingencyDeadline({ since }: { since: string }) {
  const deadline = contingencyDeadline(since)
  const overdue = deadline.getTime() < Date.now()
  return (
    <p className={overdue ? 'text-ui text-destructive' : 'text-ui text-muted-foreground'}>
      {overdue ? 'Prazo de transmissão vencido em ' : 'Transmitir à SEFAZ até '}
      {formatDeadline(deadline)}.
    </p>
  )
}

export function ContingencyRejectedNotice({ document }: { document: FiscalDocument }) {
  if (!document.contingencyRejectedAt) return null
  return (
    <div
      role="alert"
      className="border-destructive text-ui flex flex-col gap-1 rounded-md border p-3"
    >
      <p className="text-destructive font-medium">
        O cliente já levou o DANFE desta nota, mas a SEFAZ a rejeitou na transmissão.
      </p>
      {document.statusMessage ? <p>Motivo: {document.statusMessage}</p> : null}
      <p className="text-muted-foreground">
        Corrija o que a SEFAZ apontou (cadastro do produto ou configuração da unidade) e emita de
        novo abaixo. A nota em contingência entregue não tem validade até lá.
      </p>
    </div>
  )
}
