'use client'

import {
  syncInboundNfe,
  type InboundNfeActionState,
} from '@/features/fiscal/adapters/inbound-nfe.actions'
import {
  formatWait,
  inboundStatus,
  type InboundDocument,
  type InboundItem,
} from '@/features/fiscal/core/inbound-nfe'
import { formatCnpj } from '@cbrl/br'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Badge,
  Banner,
  BannerDescription,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  EmptyState,
  SubmitButton,
} from '@cbrl/design'
import { FileText } from 'lucide-react'
import { useActionState } from 'react'

const INITIAL: InboundNfeActionState = { ok: false }

const TONE = {
  neutral: 'neutral',
  pending: 'warning',
  success: 'success',
  danger: 'destructive',
} as const

type Props = {
  unitId: string
  timeZone: string
  enabled: boolean
  canAct: boolean
  waitMs: number
  running: boolean
  lastMessage: string | null
  documents: InboundDocument[]
}

export function InboundNfeList(props: Props) {
  const dateFormat = new Intl.DateTimeFormat('pt-BR', {
    timeZone: props.timeZone,
    dateStyle: 'short',
  })

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">
        As NF-e emitidas para o CNPJ desta unidade são baixadas da SEFAZ de hora em hora. Para
        receber o XML completo de cada nota, a empresa registra automaticamente a ciência da
        operação, que só informa que a nota existe e não confirma a compra.
      </p>
      {!props.enabled ? (
        <Banner tone="info">
          <BannerDescription>
            O download de notas de compra está desligado nesta unidade.
          </BannerDescription>
        </Banner>
      ) : null}
      {props.canAct && props.enabled ? (
        <SyncForm
          unitId={props.unitId}
          waitMs={props.waitMs}
          running={props.running}
          lastMessage={props.lastMessage}
        />
      ) : null}
      {props.documents.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="Nenhuma nota de compra"
          description="As NF-e emitidas para o CNPJ desta unidade aparecem aqui depois da sincronização com a SEFAZ."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Notas de compra">
          {props.documents.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              date={document.issuedAt ? dateFormat.format(new Date(document.issuedAt)) : '—'}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function SyncForm({
  unitId,
  waitMs,
  running,
  lastMessage,
}: {
  unitId: string
  waitMs: number
  running: boolean
  lastMessage: string | null
}) {
  const [state, action] = useActionState(syncInboundNfe, INITIAL)
  const blocked = waitMs > 0 || running
  const idle =
    waitMs > 0 ? `Próxima consulta em ${formatWait(waitMs)}.` : (state.message ?? lastMessage ?? '')
  return (
    <form action={action} className="flex flex-wrap items-center gap-2" aria-label="Sincronizar">
      <input type="hidden" name="unitId" value={unitId} />
      <SubmitButton variant="outline" disabled={blocked} pendingLabel="Sincronizando…">
        Sincronizar agora
      </SubmitButton>
      <span className="text-caption text-muted-foreground" role="status">
        {state.error ?? (running ? 'Sincronização em andamento.' : idle)}
      </span>
    </form>
  )
}

function DocumentRow({ document, date }: { document: InboundDocument; date: string }) {
  const status = inboundStatus(document)
  const supplier = document.issuerName || 'Emitente sem nome'
  return (
    <li className="flex flex-col gap-2 p-3" aria-label={supplier}>
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="truncate font-medium">{supplier}</span>
            <span className="tabular-nums">{formatBRLFromCents(document.totalCents)}</span>
          </div>
          <div className="text-caption text-muted-foreground flex flex-wrap items-center gap-2">
            <span>{date}</span>
            {document.issuerCnpj?.length === 14 ? (
              <span>{formatCnpj(document.issuerCnpj)}</span>
            ) : null}
            <Badge tone={TONE[status.tone]}>{status.label}</Badge>
          </div>
          {document.manifestStatus === 'rejected' && document.manifestMessage ? (
            <p className="text-caption text-destructive">{document.manifestMessage}</p>
          ) : null}
        </div>
      </div>
      {document.items.length > 0 ? <Items items={document.items} /> : null}
    </li>
  )
}

function Items({ items }: { items: InboundItem[] }) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          {items.length === 1 ? 'Ver 1 item' : `Ver ${items.length} itens`}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="flex flex-col gap-2 pt-2" aria-label="Itens da nota">
          {items.map((item) => (
            <li key={item.line} className="flex flex-col">
              <span>{item.description}</span>
              <span className="text-caption text-muted-foreground">
                {[
                  `${item.quantity.toLocaleString('pt-BR')} ${item.unit}`,
                  formatBRLFromCents(item.totalCents),
                  item.ncm ? `NCM ${item.ncm}` : null,
                  item.gtin ? `GTIN ${item.gtin}` : 'Sem GTIN',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}
