'use client'

import type { FiscalRecipient } from '@/domain'
import { anonymizeFiscalRecipient } from '@/features/fiscal/adapters/nfe.actions'
import { NfeRecipientDialog } from '@/features/fiscal/ui/NfeRecipientDialog'
import { useNfeAction } from '@/features/fiscal/ui/use-nfe-action'
import { formatCnpj, formatCpf } from '@cbrl/br/tax-id'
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
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FieldError,
} from '@cbrl/design'
import { useState } from 'react'

function formatTaxId(taxId: string): string {
  return taxId.length === 11 ? formatCpf(taxId) : formatCnpj(taxId)
}

export function FiscalRecipientsSection({
  recipients,
  canAnonymize,
}: {
  recipients: FiscalRecipient[]
  canAnonymize: boolean
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-body">Destinatários da NF-e</CardTitle>
        <NfeRecipientDialog />
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {recipients.length === 0 ? (
          <p className="text-ui text-muted-foreground">
            Nenhum destinatário. Eles também podem ser cadastrados ao emitir a NF-e na comanda.
          </p>
        ) : null}
        {recipients.map((recipient) => (
          <div
            key={recipient.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 first:border-t-0 first:pt-0"
          >
            <div className="flex flex-col">
              <span className="text-ui font-medium">{recipient.name}</span>
              <span className="text-caption text-muted-foreground">
                {formatTaxId(recipient.taxId)} · {recipient.cityName}/{recipient.state}
              </span>
            </div>
            <div className="flex gap-1">
              <NfeRecipientDialog recipient={recipient} />
              {canAnonymize ? <AnonymizeRecipient recipient={recipient} /> : null}
            </div>
          </div>
        ))}
        <p className="text-caption text-muted-foreground">
          Editar um destinatário vale para as próximas notas. As notas já emitidas guardam a cópia
          legal dos dados.
        </p>
      </CardContent>
    </Card>
  )
}

function AnonymizeRecipient({ recipient }: { recipient: FiscalRecipient }) {
  const [open, setOpen] = useState(false)
  const { pending, error, run } = useNfeAction(anonymizeFiscalRecipient)

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    const formData = new FormData()
    formData.set('id', recipient.id)
    run(formData, () => setOpen(false))
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="text-destructive">
          Apagar dados
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Apagar os dados de {recipient.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            CPF/CNPJ, nome, e-mail e endereço são apagados e não podem ser recuperados. As notas já
            emitidas continuam com a cópia exigida pela legislação fiscal.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? <FieldError>{error}</FieldError> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Voltar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            pendingLabel="Apagando…"
            onClick={onConfirm}
          >
            Apagar dados
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
