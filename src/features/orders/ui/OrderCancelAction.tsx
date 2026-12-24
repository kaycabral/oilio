'use client'

import { cancelClosedSale } from '@/features/orders/adapters/cancel-sale.actions'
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

export function CancelClosedSaleAction({
  orderId,
  hasNfce,
  onCancelled,
}: {
  orderId: string
  hasNfce: boolean
  onCancelled: () => void
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    setError(null)
    startTransition(async () => {
      const res = await cancelClosedSale(orderId)
      router.refresh()
      if (!res.ok) {
        setError(res.error)
        return
      }
      setOpen(false)
      toast.success(hasNfce ? 'Venda e NFC-e canceladas' : 'Venda cancelada')
      onCancelled()
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="text-destructive">
          Cancelar venda
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancelar esta venda?</AlertDialogTitle>
          <AlertDialogDescription>
            {hasNfce
              ? 'A NFC-e é cancelada na SEFAZ e a venda é estornada: estoque, caixa e comissões voltam. Não dá para desfazer.'
              : 'A venda é estornada: estoque, caixa e comissões voltam. Não dá para desfazer.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <p className="text-destructive text-ui" role="alert">
            {error}
          </p>
        ) : null}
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
