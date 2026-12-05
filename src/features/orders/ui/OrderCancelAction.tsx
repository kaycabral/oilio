'use client'

import { cancelOrder } from '@/features/orders/adapters/orders.actions'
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
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export function CancelOrderAction({
  orderId,
  disabled,
  onCancelled,
}: {
  orderId: string
  disabled: boolean
  onCancelled: () => void
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    startTransition(async () => {
      const res = await cancelOrder(orderId)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setOpen(false)
      toast.success('Venda cancelada')
      onCancelled()
      router.refresh()
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="text-destructive" disabled={disabled}>
          Cancelar venda
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancelar esta venda?</AlertDialogTitle>
          <AlertDialogDescription>
            Os itens são descartados e nada é registrado no caixa nem nas comissões.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Voltar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            pending={pending}
            pendingLabel="Cancelando…"
            onClick={onConfirm}
          >
            Cancelar venda
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
