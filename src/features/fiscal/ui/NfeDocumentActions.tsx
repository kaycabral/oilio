'use client'

import type { NfeActionResult } from '@/features/fiscal/adapters/nfe.actions'
import { cancelNfe, correctNfe, returnNfe } from '@/features/fiscal/adapters/nfe.actions'
import { NFE_CORRECTION_MAX, NFE_REASON_MAX, NFE_REASON_MIN } from '@/features/fiscal/core/nfe-form'
import { useNfeAction } from '@/features/fiscal/ui/use-nfe-action'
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
  Button,
  FieldError,
  Label,
  Textarea,
} from '@cbrl/design'
import { useId, useState } from 'react'

type EventDialog = {
  trigger: string
  title: string
  description: string
  confirm: string
  pendingLabel: string
  field: 'correction' | 'reason'
  max: number
  destructive?: boolean
  action: (formData: FormData) => Promise<NfeActionResult>
}

const CORRECTION: EventDialog = {
  trigger: 'Carta de correção',
  title: 'Enviar carta de correção?',
  description:
    'A CC-e corrige dados da nota que não mudam valores, impostos, destinatário nem a data. A última carta substitui as anteriores.',
  confirm: 'Enviar CC-e',
  pendingLabel: 'Enviando…',
  field: 'correction',
  max: NFE_CORRECTION_MAX,
  action: correctNfe,
}

const CANCEL: EventDialog = {
  trigger: 'Cancelar NF-e',
  title: 'Cancelar esta NF-e?',
  description:
    'O cancelamento vai para a SEFAZ e não pode ser desfeito. O prazo é de 24 horas após a autorização; depois disso, emita uma devolução.',
  confirm: 'Cancelar NF-e',
  pendingLabel: 'Cancelando…',
  field: 'reason',
  max: NFE_REASON_MAX,
  destructive: true,
  action: cancelNfe,
}

export function NfeDocumentActions({
  orderId,
  documentId,
  canReturn,
}: {
  orderId: string
  documentId: string
  canReturn: boolean
}) {
  return (
    <>
      <NfeEventDialog orderId={orderId} documentId={documentId} dialog={CORRECTION} />
      {canReturn ? <ReturnNfe orderId={orderId} documentId={documentId} /> : null}
      <NfeEventDialog orderId={orderId} documentId={documentId} dialog={CANCEL} />
    </>
  )
}

function NfeEventDialog({
  orderId,
  documentId,
  dialog,
}: {
  orderId: string
  documentId: string
  dialog: EventDialog
}) {
  const uid = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const { pending, error, run } = useNfeAction(dialog.action)
  const length = text.trim().length

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    const formData = new FormData()
    formData.set('orderId', orderId)
    formData.set('documentId', documentId)
    formData.set(dialog.field, text)
    run(formData, () => {
      setText('')
      setOpen(false)
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className={dialog.destructive ? 'text-destructive' : undefined}
        >
          {dialog.trigger}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{dialog.title}</AlertDialogTitle>
          <AlertDialogDescription>{dialog.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-text`}>
            {dialog.field === 'correction' ? 'Correção' : 'Motivo'}
          </Label>
          <Textarea
            autoComplete="off"
            id={`${uid}-text`}
            value={text}
            maxLength={dialog.max}
            onChange={(event) => setText(event.target.value)}
            disabled={pending}
          />
          <p className="text-caption text-muted-foreground">
            De {NFE_REASON_MIN} a {dialog.max} caracteres.
          </p>
          {error ? <FieldError>{error}</FieldError> : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Voltar</AlertDialogCancel>
          <AlertDialogAction
            variant={dialog.destructive ? 'destructive' : undefined}
            pending={pending}
            pendingLabel={dialog.pendingLabel}
            disabled={length < NFE_REASON_MIN || length > dialog.max}
            onClick={onConfirm}
          >
            {dialog.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function ReturnNfe({ orderId, documentId }: { orderId: string; documentId: string }) {
  const [open, setOpen] = useState(false)
  const { pending, error, run } = useNfeAction(returnNfe)

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    const formData = new FormData()
    formData.set('orderId', orderId)
    formData.set('documentId', documentId)
    run(formData, () => setOpen(false))
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost">
          Devolução
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Emitir NF-e de devolução?</AlertDialogTitle>
          <AlertDialogDescription>
            Uma NF-e de entrada devolve todos os produtos desta nota, referenciando a venda.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? <FieldError>{error}</FieldError> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Voltar</AlertDialogCancel>
          <AlertDialogAction pending={pending} pendingLabel="Emitindo…" onClick={onConfirm}>
            Emitir devolução
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
