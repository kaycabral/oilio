'use client'

import { VERTICALS, type Vertical } from '@/domain'
import { createOrg } from '@/features/onboarding/adapters/onboarding.actions'
import { forgetOfflineAgenda } from '@/shared/offline/offline-agenda-storage'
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

  function onSubmit(formData: FormData) {
    setError(null)
    startTransition(async () => {
      const res = await createOrg(formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setOpen(false)
      onCreated?.()
      forgetOfflineAgenda()
      await setActiveOrg(res.orgId)
    })
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={setOpen}
      title="Novo negócio"
      onSubmit={onSubmit}
      pending={pending}
      submitLabel="Criar negócio"
    >
      <>
        <div className="flex flex-col gap-2">
          <Label htmlFor="new-org-name">Nome do negócio</Label>
          <Input
            autoComplete="off"
            id="new-org-name"
            name="name"
            required
            minLength={2}
            placeholder="Barbearia do Bairro"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="new-org-vertical">Segmento</Label>
          <Select name="vertical" required>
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
        {error ? <p className="text-destructive text-ui">{error}</p> : null}
      </>
    </CreateDialog>
  )
}
