'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import { cancelInvite, resendInvite } from '@/features/team/adapters/team.actions'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@cbrl/design'
import { Send, XCircle } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export function InviteRowActions({
  inviteId,
  label,
  phone,
}: {
  inviteId: string
  label: string
  phone: string
}) {
  const router = useRouter()
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [, startTransition] = useTransition()

  function resend(): void {
    const popup = window.open('', '_blank')
    startTransition(async () => {
      const res = await resendInvite(inviteId)
      if (!res.ok) {
        popup?.close()
        toast.error(res.error)
        return
      }
      if (popup) {
        popup.opener = null
        popup.location.href = res.whatsappHref
      }
      toast.success('Novo convite aberto no WhatsApp. O link anterior deixou de valer.')
      router.refresh()
    })
  }

  function cancel(): void {
    setConfirmingCancel(false)
    startTransition(async () => {
      const res = await cancelInvite(inviteId)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success('Convite cancelado')
      router.refresh()
    })
  }

  const actions: RowAction[] = [
    { kind: 'button', label: 'Reenviar convite', icon: <Send />, onClick: resend },
    {
      kind: 'button',
      label: 'Cancelar convite',
      icon: <XCircle />,
      destructive: true,
      onClick: () => setConfirmingCancel(true),
    },
  ]

  return (
    <>
      <RowActions actions={actions} label={`Ações do convite de ${label}`} />
      <AlertDialog open={confirmingCancel} onOpenChange={setConfirmingCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar convite?</AlertDialogTitle>
            <AlertDialogDescription>
              O link enviado para {phone} deixa de funcionar. Você pode convidar de novo quando
              quiser.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={cancel}>
              Cancelar convite
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
