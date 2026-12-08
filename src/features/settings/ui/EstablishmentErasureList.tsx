'use client'

import {
  blockMyDataInEstablishmentAction,
  blockMyDataInEstablishmentWarningAction,
} from '@/features/settings/adapters/privacy.actions'
import { useSettingsReload } from '@/features/settings/ui/settings-modal-context'
import type { LinkedEstablishment } from '@/shared/identity/org-links'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export function EstablishmentErasureList({
  establishments,
}: {
  establishments: LinkedEstablishment[]
}) {
  const title = 'Estabelecimentos onde você é cliente'
  if (establishments.length === 0) {
    return (
      <SettingsGroup title={title}>
        <SettingsEmpty>Você não é cliente de nenhum estabelecimento no momento.</SettingsEmpty>
      </SettingsGroup>
    )
  }

  return (
    <SettingsGroup title={title} listLabel="Estabelecimentos">
      {establishments.map((est) => (
        <SettingsItem
          key={est.orgId}
          as="li"
          label={est.name}
          description="Exclui seus dados só neste estabelecimento; a conta segue nos demais."
        >
          <EraseInEstablishment establishment={est} />
        </SettingsItem>
      ))}
    </SettingsGroup>
  )
}

function EraseInEstablishment({ establishment }: { establishment: LinkedEstablishment }) {
  const router = useRouter()
  const reloadSection = useSettingsReload()
  const [open, setOpen] = useState(false)
  const [warning, setWarning] = useState<{ hasActiveSubscription: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function onOpenChange(next: boolean) {
    setOpen(next)
    setError(null)
    if (!next) {
      setWarning(null)
      return
    }
    setWarning(null)
    startTransition(async () => {
      const fd = new FormData()
      fd.set('orgId', establishment.orgId)
      const res = await blockMyDataInEstablishmentWarningAction(fd)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setWarning({ hasActiveSubscription: res.hasActiveSubscription })
    })
  }

  function onConfirm() {
    setError(null)
    startTransition(async () => {
      const fd = new FormData()
      fd.set('orgId', establishment.orgId)
      const res = await blockMyDataInEstablishmentAction(fd)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setOpen(false)
      toast.success(
        res.cancelledActiveSubscription
          ? `Seus dados em ${establishment.name} foram excluídos e sua assinatura ativa foi cancelada.`
          : `Seus dados em ${establishment.name} foram excluídos.`,
      )
      if (reloadSection) reloadSection()
      else router.refresh()
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(true)}>
        Excluir meus dados deste estabelecimento
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Excluir dados em {establishment.name}</DialogTitle>
          <DialogDescription>
            Seus dados de cliente neste estabelecimento serão bloqueados (LGPD, art. 18). Você
            continua com sua conta nos demais estabelecimentos. Esta ação não pode ser desfeita.
          </DialogDescription>
        </DialogHeader>

        {warning?.hasActiveSubscription ? (
          <p className="text-destructive text-ui font-medium">
            Você tem uma assinatura ativa neste estabelecimento. Ao confirmar, ela será cancelada
            imediatamente.
          </p>
        ) : null}

        {error ? <p className="text-destructive text-ui">{error}</p> : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onConfirm}
            pending={pending}
            pendingLabel="Excluindo…"
          >
            Confirmar exclusão
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
