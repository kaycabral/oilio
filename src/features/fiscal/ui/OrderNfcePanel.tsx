'use client'

import { formatAccessKey, type FiscalDocument, type Order } from '@/domain'
import { cancelNfce, issueNfce, retransmitNfce } from '@/features/fiscal/adapters/nfce.actions'
import { nfceCancelDeadline } from '@/features/fiscal/core/nfce-cancel-window'
import { formatDeadline } from '@/features/fiscal/core/nfce-contingency'
import { CANCEL_REASON_MAX, CANCEL_REASON_MIN } from '@/features/fiscal/core/nfce-form'
import { formatNoteTaxId } from '@/features/fiscal/core/note-buyer'
import {
  issuedSaleModel,
  issuesBoth,
  nfceBuyerRequired,
  pendingOrderInvoices,
} from '@/features/fiscal/core/order-invoices'
import { IssueAttemptFeedback } from '@/features/fiscal/ui/IssueAttemptFeedback'
import {
  ContingencyDeadline,
  ContingencyRejectedNotice,
} from '@/features/fiscal/ui/NfceContingencyNotice'
import type { NoteSale } from '@/features/fiscal/ui/NfceSaleBuyerField'
import { NfceSaleBuyerField } from '@/features/fiscal/ui/NfceSaleBuyerField'
import { OrderInvoicesForm } from '@/features/fiscal/ui/OrderInvoicesForm'
import { OrderNfePanel, type OrderNfeData } from '@/features/fiscal/ui/OrderNfePanel'
import { OrderNfsePanel, type OrderNfseData } from '@/features/fiscal/ui/OrderNfsePanel'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Badge,
  Button,
  FieldError,
  Input,
  Label,
  Textarea,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export type ClosedOrderNfceData = {
  enabled: boolean
  documents: FiscalDocument[]
  buyerIdThresholdCents: number | null
  unitState: string | null
  timeZone: string
  nfse: OrderNfseData | null
  nfe: OrderNfeData | null
  unitId: string
  customer: NoteSale['customer']
}

export function ClosedOrderNfce({
  order,
  nfce,
  canCharge,
}: {
  order: Pick<Order, 'id' | 'status' | 'items' | 'subtotalCents' | 'discountCents'> | null
  nfce: ClosedOrderNfceData | null
  canCharge: boolean
}) {
  if (order?.status !== 'closed' || !nfce) return null
  const issued = issuedSaleModel({
    nfceStatuses: nfce.documents.map((d) => d.status),
    nfeDocuments: nfce.nfe?.documents ?? [],
  })
  const buyerRequired = nfceBuyerRequired(order, nfce.buyerIdThresholdCents)
  const both = issuesBoth(
    pendingOrderInvoices({
      items: order.items,
      nfce: {
        enabled: nfce.enabled && issued !== 'nfe',
        statuses: nfce.documents.map((d) => d.status),
      },
      nfse: nfce.nfse
        ? { enabled: nfce.nfse.enabled, statuses: nfce.nfse.documents.map((d) => d.status) }
        : null,
    }),
  )
  return (
    <>
      {both && canCharge ? (
        <OrderInvoicesForm
          orderId={order.id}
          buyerRequired={buyerRequired}
          defaultTaxId={formatNoteTaxId(nfce.customer?.taxId ?? null)}
        />
      ) : null}
      {nfce.enabled && (issued !== 'nfe' || nfce.documents.length > 0) ? (
        <OrderNfcePanel
          orderId={order.id}
          documents={nfce.documents}
          defaultBuyerTaxId={nfce.customer?.taxId ?? null}
          buyerRequired={buyerRequired}
          canCharge={canCharge}
          issuedAsNfe={issued === 'nfe'}
          sale={{ unitId: nfce.unitId, customer: nfce.customer }}
          cancelWindow={{ state: nfce.unitState, timeZone: nfce.timeZone }}
        />
      ) : null}
      {nfce.nfe?.enabled && (issued !== 'nfce' || nfce.nfe.documents.length > 0) ? (
        <OrderNfePanel
          orderId={order.id}
          data={nfce.nfe}
          canCharge={canCharge}
          canIssue={issued !== 'nfce'}
        />
      ) : null}
      {nfce.nfse?.enabled ? (
        <OrderNfsePanel orderId={order.id} documents={nfce.nfse.documents} canCharge={canCharge} />
      ) : null}
    </>
  )
}

const STATUS_LABEL: Record<FiscalDocument['status'], string> = {
  pending: 'Aguardando SEFAZ',
  contingency: 'Em contingência',
  authorized: 'Autorizada',
  rejected: 'Rejeitada',
  denied: 'Denegada',
  cancelled: 'Cancelada',
}

export function OrderNfcePanel({
  orderId,
  documents,
  defaultBuyerTaxId,
  buyerRequired,
  canCharge,
  issuedAsNfe = false,
  cancelWindow,
  sale,
}: {
  orderId: string
  documents: FiscalDocument[]
  defaultBuyerTaxId: string | null
  buyerRequired: boolean
  canCharge: boolean
  issuedAsNfe?: boolean
  cancelWindow?: CancelWindow
  sale?: NoteSale
}) {
  const live = documents.find(
    (d) => d.status === 'authorized' || d.status === 'cancelled' || d.status === 'contingency',
  )
  const lastRejected = documents.find((d) => d.status === 'rejected' || d.status === 'pending')

  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4" aria-label="Nota fiscal">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-ui font-medium">Nota fiscal (NFC-e)</h3>
        {live ? (
          <Badge variant={BADGE_VARIANT[live.status]}>{STATUS_LABEL[live.status]}</Badge>
        ) : null}
      </div>
      {live ? (
        <IssuedDocument
          orderId={orderId}
          document={live}
          canCharge={canCharge}
          cancelWindow={cancelWindow}
        />
      ) : (
        <>
          {lastRejected?.contingencyRejectedAt ? (
            <ContingencyRejectedNotice document={lastRejected} />
          ) : null}
          <UnissuedNfce
            orderId={orderId}
            defaultBuyerTaxId={defaultBuyerTaxId}
            buyerRequired={buyerRequired}
            canCharge={canCharge}
            issuedAsNfe={issuedAsNfe}
            sale={sale}
            lastAttempt={
              lastRejected?.contingencyRejectedAt ? null : (lastRejected?.statusMessage ?? null)
            }
          />
        </>
      )}
    </section>
  )
}

function UnissuedNfce({
  orderId,
  defaultBuyerTaxId,
  buyerRequired,
  canCharge,
  issuedAsNfe,
  sale,
  lastAttempt,
}: {
  orderId: string
  defaultBuyerTaxId: string | null
  buyerRequired: boolean
  canCharge: boolean
  issuedAsNfe: boolean
  sale?: NoteSale
  lastAttempt: string | null
}) {
  if (issuedAsNfe) {
    return (
      <p className="text-ui text-muted-foreground">
        Esta venda já tem NF-e autorizada, então não recebe NFC-e.
      </p>
    )
  }
  if (!canCharge) return <IssueAttemptFeedback error={null} lastAttempt={lastAttempt} />
  return (
    <IssueForm
      orderId={orderId}
      defaultBuyerTaxId={defaultBuyerTaxId}
      buyerRequired={buyerRequired}
      sale={sale}
      lastAttempt={lastAttempt}
    />
  )
}

function IssueForm({
  orderId,
  defaultBuyerTaxId,
  buyerRequired,
  sale,
  lastAttempt,
}: {
  orderId: string
  defaultBuyerTaxId: string | null
  buyerRequired: boolean
  sale?: NoteSale
  lastAttempt: string | null
}) {
  const [buyerTaxId, setBuyerTaxId] = useState(formatNoteTaxId(defaultBuyerTaxId))
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const label = buyerRequired ? 'CPF ou CNPJ do comprador' : 'CPF ou CNPJ na nota (opcional)'

  function onSubmit(formData: FormData) {
    setError(null)
    startTransition(async () => {
      const result = await issueNfce(formData)
      if (!result.ok) {
        setError(result.error)
        router.refresh()
        return
      }
      toast.success(result.message ?? 'NFC-e autorizada')
      router.refresh()
    })
  }

  const required = buyerRequired ? (
    <p id="nfce-buyer-hint" className="text-caption text-muted-foreground">
      Obrigatório: a venda passa do limite da unidade para nota sem identificação.
    </p>
  ) : null

  return (
    <form action={onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="orderId" value={orderId} />
      {sale ? (
        <NfceSaleBuyerField
          orderId={orderId}
          sale={sale}
          value={buyerTaxId}
          onChange={setBuyerTaxId}
          label={label}
          required={buyerRequired}
          disabled={pending}
          hint={required}
        />
      ) : (
        <>
          <Label htmlFor="nfce-buyer">{label}</Label>
          <Input
            autoComplete="off"
            id="nfce-buyer"
            name="buyerTaxId"
            inputMode="numeric"
            value={buyerTaxId}
            onChange={(event) => setBuyerTaxId(event.target.value)}
            required={buyerRequired}
            aria-describedby={buyerRequired ? 'nfce-buyer-hint' : undefined}
            disabled={pending}
          />
          {required}
        </>
      )}
      <Button type="submit" className="self-start" pending={pending} pendingLabel="Emitindo…">
        Emitir NFC-e
      </Button>
      <IssueAttemptFeedback error={error} lastAttempt={lastAttempt} />
    </form>
  )
}

type CancelWindow = { state: string | null; timeZone: string }

export function NfceCancelDeadline({
  authorizedAt,
  cancelWindow,
}: {
  authorizedAt: string
  cancelWindow: CancelWindow
}) {
  const deadline = nfceCancelDeadline(authorizedAt, cancelWindow.state)
  const expired = deadline.getTime() <= Date.now()
  const when = formatDeadline(deadline, cancelWindow.timeZone)
  return (
    <p className={expired ? 'text-ui text-destructive' : 'text-ui text-muted-foreground'}>
      {expired
        ? `Prazo de cancelamento na SEFAZ encerrado em ${when}. Para desfazer a venda, fale com o contador sobre a devolução.`
        : `Pode ser cancelada até ${when}.`}
    </p>
  )
}

function IssuedDocument({
  orderId,
  document,
  canCharge,
  cancelWindow,
}: {
  orderId: string
  document: FiscalDocument
  canCharge: boolean
  cancelWindow?: CancelWindow
}) {
  return (
    <div className="flex flex-col gap-2">
      <dl className="text-ui grid grid-cols-[8rem_1fr] gap-1">
        <dt className="text-muted-foreground">Número</dt>
        <dd>
          {document.number} · série {document.series}
          {document.environment === 'homologation' ? ' · homologação' : ''}
        </dd>
        <dt className="text-muted-foreground">Protocolo</dt>
        <dd>{document.protocol}</dd>
        {document.cancelProtocol ? (
          <>
            <dt className="text-muted-foreground">Cancelamento</dt>
            <dd>Protocolo {document.cancelProtocol}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Chave</dt>
        <dd className="text-caption font-mono break-all">
          {document.accessKey ? formatAccessKey(document.accessKey) : '—'}
        </dd>
      </dl>
      {document.status === 'authorized' && document.authorizedAt && cancelWindow ? (
        <NfceCancelDeadline authorizedAt={document.authorizedAt} cancelWindow={cancelWindow} />
      ) : null}
      {document.status === 'contingency' ? (
        <p className="text-ui text-muted-foreground">
          Emitida sem resposta da SEFAZ: o DANFE já vale para o cliente e a nota é transmitida
          automaticamente assim que a SEFAZ voltar.
        </p>
      ) : null}
      {document.status === 'contingency' && document.contingencySince ? (
        <ContingencyDeadline since={document.contingencySince} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <a href={`/api/fiscal-documents/${document.id}/danfe`} target="_blank" rel="noopener">
            Imprimir DANFE
          </a>
        </Button>
        {document.status === 'authorized' && canCharge ? (
          <CancelDocument orderId={orderId} documentId={document.id} />
        ) : null}
        {document.status === 'contingency' && canCharge ? (
          <RetransmitDocument orderId={orderId} documentId={document.id} />
        ) : null}
      </div>
    </div>
  )
}

const BADGE_VARIANT: Record<FiscalDocument['status'], 'success' | 'secondary' | 'destructive'> = {
  pending: 'secondary',
  contingency: 'secondary',
  authorized: 'success',
  rejected: 'destructive',
  denied: 'destructive',
  cancelled: 'destructive',
}

function RetransmitDocument({ orderId, documentId }: { orderId: string; documentId: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await retransmitNfce(formData)
      router.refresh()
      if (result.ok) toast.success(result.message ?? 'NFC-e autorizada')
      else toast.error(result.error)
    })
  }

  return (
    <form action={onSubmit}>
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="documentId" value={documentId} />
      <Button type="submit" variant="outline" pending={pending} pendingLabel="Transmitindo…">
        Transmitir agora
      </Button>
    </form>
  )
}

function CancelDocument({ orderId, documentId }: { orderId: string; documentId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const validReason =
    reason.trim().length >= CANCEL_REASON_MIN && reason.trim().length <= CANCEL_REASON_MAX

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    const formData = new FormData()
    formData.set('orderId', orderId)
    formData.set('documentId', documentId)
    formData.set('reason', reason)
    setError(null)
    startTransition(async () => {
      const result = await cancelNfce(formData)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOpen(false)
      toast.success(result.message ?? 'NFC-e cancelada')
      router.refresh()
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="text-destructive">
          Cancelar NFC-e
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancelar esta NFC-e?</AlertDialogTitle>
          <AlertDialogDescription>
            O cancelamento vai para a SEFAZ e não pode ser desfeito. A venda continua registrada.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="nfce-cancel-reason">Motivo</Label>
          <Textarea
            autoComplete="off"
            id="nfce-cancel-reason"
            value={reason}
            maxLength={CANCEL_REASON_MAX}
            onChange={(event) => setReason(event.target.value)}
            disabled={pending}
          />
          <p className="text-caption text-muted-foreground">
            Mínimo de {CANCEL_REASON_MIN} caracteres.
          </p>
          {error ? <FieldError>{error}</FieldError> : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Voltar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            pendingLabel="Cancelando…"
            disabled={!validReason}
            onClick={onConfirm}
          >
            Cancelar NFC-e
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
