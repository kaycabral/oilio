'use client'

import { VERTICALS, type Vertical } from '@/domain'
import { createOrg } from '@/features/onboarding/adapters/onboarding.actions'
import { useDialogFields } from '@/hooks/use-dialog-fields'
import { useOrg } from '@/shared/org/org-context'
import {
  CreateDialog,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { useState, useTransition } from 'react'

const VERTICAL_LABELS: Record<Vertical, string> = {
  barbershop: 'Barbearia',
  auto_wash: 'Lavagem automotiva',
  auto_detailing: 'Estética automotiva',
  other: 'Outro',
}

export function NewOrgDialog({
  open,
  onOpenChange: setOpen,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: () => void
}) {
  const { setActiveOrg } = useOrg()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const fields = useDialogFields()

  function onSubmit() {
    const formData = fields.readFormData()
    setError(null)
    startTransition(async () => {
      const res = await createOrg(formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      await setActiveOrg(res.orgId)
      setOpen(false)
      onCreated?.()
    })
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={setOpen}
      title="Novo negócio"
      description="Você pode mudar depois."
      onSubmit={onSubmit}
      canSubmit={fields.isValid}
      pending={pending}
      submitLabel="Criar negócio"
    >
      <fieldset
        ref={fields.ref}
        onInput={fields.refresh}
        onChange={fields.refresh}
        className="contents"
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="new-org-name" className="text-sm font-medium">
            Nome do negócio
          </Label>
          <Input
            id="new-org-name"
            name="name"
            required
            minLength={2}
            placeholder="Barbearia do Bairro"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="new-org-vertical" className="text-sm font-medium">
            Segmento
          </Label>
          <Select name="vertical" required onValueChange={fields.refresh}>
            <SelectTrigger id="new-org-vertical">
              <SelectValue placeholder="Escolha o segmento" />
            </SelectTrigger>
            <SelectContent>
              {VERTICALS.map((v) => (
                <SelectItem key={v} value={v}>
                  {VERTICAL_LABELS[v]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {error ? <p className="text-destructive text-sm">{error}</p> : null}
      </fieldset>
    </CreateDialog>
  )
}
