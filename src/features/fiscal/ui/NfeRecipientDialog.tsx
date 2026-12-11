'use client'

import type { FiscalRecipient } from '@/domain'
import { saveFiscalRecipient } from '@/features/fiscal/adapters/nfe.actions'
import { useNfeAction } from '@/features/fiscal/ui/use-nfe-action'
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FieldError,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { useId, useState } from 'react'

type TextField =
  | 'taxId'
  | 'name'
  | 'email'
  | 'postalCode'
  | 'street'
  | 'number'
  | 'complement'
  | 'district'
  | 'cityName'
  | 'cityIbgeCode'
  | 'state'

const TEXT_FIELDS: { name: TextField; label: string; max: number; numeric?: boolean }[] = [
  { name: 'taxId', label: 'CPF ou CNPJ', max: 18, numeric: true },
  { name: 'name', label: 'Nome ou razão social', max: 60 },
  { name: 'email', label: 'E-mail (opcional)', max: 60 },
  { name: 'postalCode', label: 'CEP', max: 9, numeric: true },
  { name: 'street', label: 'Rua', max: 60 },
  { name: 'number', label: 'Número', max: 60 },
  { name: 'complement', label: 'Complemento (opcional)', max: 60 },
  { name: 'district', label: 'Bairro', max: 60 },
  { name: 'cityName', label: 'Município', max: 60 },
  { name: 'cityIbgeCode', label: 'Código IBGE do município', max: 7, numeric: true },
  { name: 'state', label: 'UF', max: 2 },
]

export function NfeRecipientDialog({
  orderId,
  recipient,
  onSaved,
}: {
  orderId?: string
  recipient?: FiscalRecipient
  onSaved?: (id: string) => void
}) {
  const uid = useId()
  const [open, setOpen] = useState(false)
  const [indicator, setIndicator] = useState(String(recipient?.ieIndicator ?? 9))
  const { pending, error, run } = useNfeAction(saveFiscalRecipient)
  const title = recipient ? 'Editar destinatário' : 'Novo destinatário'

  function onSubmit(formData: FormData) {
    if (orderId) formData.set('orderId', orderId)
    if (recipient) formData.set('id', recipient.id)
    formData.set('ieIndicator', indicator)
    run(formData, (result) => {
      if (result.id) onSaved?.(result.id)
      setOpen(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <DialogTrigger asChild>
        <Button type="button" variant={recipient ? 'ghost' : 'outline'}>
          {recipient ? 'Editar' : 'Novo destinatário'}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form action={onSubmit} className="flex flex-col gap-3">
          <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
            {TEXT_FIELDS.map((field) => (
              <div key={field.name} className="flex flex-col gap-1.5">
                <Label htmlFor={`${uid}-${field.name}`}>{field.label}</Label>
                <Input
                  autoComplete="off"
                  id={`${uid}-${field.name}`}
                  name={field.name}
                  maxLength={field.max}
                  inputMode={field.numeric ? 'numeric' : undefined}
                  defaultValue={recipient?.[field.name] ?? ''}
                />
              </div>
            ))}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${uid}-indicator`}>Contribuinte do ICMS</Label>
              <Select value={indicator} onValueChange={setIndicator}>
                <SelectTrigger id={`${uid}-indicator`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Contribuinte (tem IE)</SelectItem>
                  <SelectItem value="2">Contribuinte isento</SelectItem>
                  <SelectItem value="9">Não contribuinte</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {indicator === '1' ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${uid}-ie`}>Inscrição Estadual</Label>
                <Input
                  autoComplete="off"
                  id={`${uid}-ie`}
                  name="stateRegistration"
                  inputMode="numeric"
                  defaultValue={recipient?.stateRegistration ?? ''}
                />
              </div>
            ) : null}
          </fieldset>
          {error ? <FieldError>{error}</FieldError> : null}
          <DialogFooter>
            <Button type="submit" pending={pending} pendingLabel="Salvando…">
              Salvar destinatário
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
