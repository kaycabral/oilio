'use client'

import type { NfseDocument } from '@/domain'
import { cancelNfse, issueNfse, replaceNfse } from '@/features/fiscal/adapters/nfse.actions'
import {
  NFSE_CANCEL_REASONS,
  NFSE_REASON_MAX,
  NFSE_REASON_MIN,
} from '@/features/fiscal/core/nfse-form'
import { NfseCustomerNameField } from '@/features/fiscal/ui/NfseCustomerNameField'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export type OrderNfseData = { enabled: boolean; documents: NfseDocument[] }

const STATUS_LABEL: Record<NfseDocument['status'], string> = {
  pending: 'Aguardando Sefin',
  issued: 'Emitida',
  rejected: 'Recusada',
  cancelled: 'Cancelada',
  replaced: 'Substituída',
}

type ActionResult = { ok: true; message?: string } | { ok: false; error: string }

function useNfseAction(action: (formData: FormData) => Promise<ActionResult>) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run(formData: FormData, onDone?: () => void) {
    setError(null)
    startTransition(async () => {
      const result = await action(formData)
      router.refresh()
      if (!result.ok) {
        setError(result.error)
        return
      }
      onDone?.()
      if (result.message) toast.success(result.message)
    })
  }

  return { pending, error, run }
}

export function OrderNfsePanel({
  orderId,
  documents,
  canCharge,
}: {
  orderId: string
  documents: NfseDocument[]
  canCharge: boolean
}) {
  const live =
    documents.find((d) => d.status === 'issued') ?? documents.find((d) => d.status === 'cancelled')
  const attempt = documents.find((d) => d.status === 'rejected' || d.status === 'pending')

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border p-4"
      aria-label="Nota fiscal de serviço"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-ui font-medium">Nota fiscal de serviço (NFS-e)</h3>
        {live ? (
          <Badge variant={live.status === 'issued' ? 'success' : 'destructive'}>
            {STATUS_LABEL[live.status]}
          </Badge>
        ) : null}
      </div>
      {attempt?.statusMessage ? (
        <p className="text-ui text-destructive">Última tentativa: {attempt.statusMessage}</p>
      ) : null}
      {live ? <IssuedNfse orderId={orderId} document={live} canCharge={canCharge} /> : null}
      {!live && canCharge ? <IssueForm orderId={orderId} /> : null}
    </section>
  )
}

function IssueForm({ orderId }: { orderId: string }) {
  const { pending, error, run } = useNfseAction(issueNfse)
  const [taxId, setTaxId] = useState('')
  return (
    <form action={(formData) => run(formData)} className="flex flex-col gap-2">
      <input type="hidden" name="orderId" value={orderId} />
      <Label htmlFor="nfse-customer">CPF ou CNPJ do cliente (opcional)</Label>
      <div className="flex gap-2">
        <Input
          autoComplete="off"
          id="nfse-customer"
          name="customerTaxId"
          inputMode="numeric"
          value={taxId}
          onChange={(event) => setTaxId(event.target.value)}
          disabled={pending}
        />
        <Button type="submit" pending={pending} pendingLabel="Emitindo…">
          Emitir NFS-e
        </Button>
      </div>
      <NfseCustomerNameField id="nfse-customer-name" taxId={taxId} disabled={pending} />
      {error ? <FieldError>{error}</FieldError> : null}
    </form>
  )
}

function IssuedNfse({
  orderId,
  document,
  canCharge,
}: {
  orderId: string
  document: NfseDocument
  canCharge: boolean
}) {
  return (
    <div className="flex flex-col gap-2">
      <dl className="text-ui grid grid-cols-[8rem_1fr] gap-1">
        <dt className="text-muted-foreground">DPS</dt>
        <dd>
          {document.number} · série {document.series}
          {document.environment === 'homologation' ? ' · produção restrita' : ''}
        </dd>
        <dt className="text-muted-foreground">Chave</dt>
        <dd className="text-caption font-mono break-all">{document.accessKey ?? '—'}</dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        {document.danfseUrl ? (
          <Button asChild variant="outline">
            <a href={document.danfseUrl} target="_blank" rel="noopener noreferrer">
              Ver DANFSe
            </a>
          </Button>
        ) : null}
        {document.status === 'issued' && canCharge ? (
          <>
            <ReplaceNfse orderId={orderId} document={document} />
            <CancelNfse orderId={orderId} documentId={document.id} />
          </>
        ) : null}
      </div>
    </div>
  )
}

function validDescription(value: string): boolean {
  const length = value.trim().length
  return length >= NFSE_REASON_MIN && length <= NFSE_REASON_MAX
}

function ReplaceNfse({ orderId, document }: { orderId: string; document: NfseDocument }) {
  const [open, setOpen] = useState(false)
  const [description, setDescription] = useState('')
  const [taxId, setTaxId] = useState(document.customerTaxId ?? '')
  const [name, setName] = useState(document.customerName ?? '')
  const { pending, error, run } = useNfseAction(replaceNfse)

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    const formData = new FormData()
    formData.set('orderId', orderId)
    formData.set('documentId', document.id)
    formData.set('description', description)
    formData.set('customerTaxId', taxId)
    formData.set('customerName', name)
    run(formData, () => setOpen(false))
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost">
          Substituir
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Substituir esta NFS-e?</AlertDialogTitle>
          <AlertDialogDescription>
            Uma nova NFS-e é emitida com os dados atuais da comanda e a anterior fica substituída.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="nfse-replace-reason">Motivo</Label>
          <Textarea
            autoComplete="off"
            id="nfse-replace-reason"
            value={description}
            maxLength={NFSE_REASON_MAX}
            onChange={(event) => setDescription(event.target.value)}
            disabled={pending}
          />
          <Label htmlFor="nfse-replace-customer">CPF ou CNPJ do cliente (opcional)</Label>
          <Input
            autoComplete="off"
            id="nfse-replace-customer"
            inputMode="numeric"
            value={taxId}
            onChange={(event) => setTaxId(event.target.value)}
            disabled={pending}
          />
          <NfseCustomerNameField
            id="nfse-replace-customer-name"
            taxId={taxId}
            value={name}
            onChange={setName}
            disabled={pending}
          />
          {error ? <FieldError>{error}</FieldError> : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Voltar</AlertDialogCancel>
          <AlertDialogAction
            pending={pending}
            pendingLabel="Substituindo…"
            disabled={!validDescription(description)}
            onClick={onConfirm}
          >
            Substituir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function CancelNfse({ orderId, documentId }: { orderId: string; documentId: string }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('2')
  const [description, setDescription] = useState('')
  const { pending, error, run } = useNfseAction(cancelNfse)

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    const formData = new FormData()
    formData.set('orderId', orderId)
    formData.set('documentId', documentId)
    formData.set('reason', reason)
    formData.set('description', description)
    run(formData, () => setOpen(false))
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="text-destructive">
          Cancelar NFS-e
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancelar esta NFS-e?</AlertDialogTitle>
          <AlertDialogDescription>
            O cancelamento vai para a Sefin Nacional e não pode ser desfeito. A venda continua
            registrada.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="nfse-cancel-code">Motivo</Label>
          <Select value={reason} onValueChange={setReason} disabled={pending}>
            <SelectTrigger id="nfse-cancel-code">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {NFSE_CANCEL_REASONS.map((option) => (
                <SelectItem key={option.code} value={String(option.code)}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Label htmlFor="nfse-cancel-reason">Descrição</Label>
          <Textarea
            autoComplete="off"
            id="nfse-cancel-reason"
            value={description}
            maxLength={NFSE_REASON_MAX}
            onChange={(event) => setDescription(event.target.value)}
            disabled={pending}
          />
          <p className="text-caption text-muted-foreground">
            Mínimo de {NFSE_REASON_MIN} caracteres.
          </p>
          {error ? <FieldError>{error}</FieldError> : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Voltar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            pendingLabel="Cancelando…"
            disabled={!validDescription(description)}
            onClick={onConfirm}
          >
            Cancelar NFS-e
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
