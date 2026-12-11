'use client'

import { returnNfe } from '@/features/fiscal/adapters/nfe.actions'
import type { ReturnableLine } from '@/features/fiscal/core/nfe-return'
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
  Input,
  Label,
} from '@cbrl/design'
import { useId, useState } from 'react'

function formatQuantity(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
}

export function NfeReturnDialog({
  orderId,
  documentId,
  lines,
}: {
  orderId: string
  documentId: string
  lines: ReturnableLine[]
}) {
  const uid = useId()
  const [open, setOpen] = useState(false)
  const [quantities, setQuantities] = useState<Record<number, string>>({})
  const { pending, error, run } = useNfeAction(returnNfe)
  const openLines = lines.filter((line) => line.remaining > 0)

  function onOpenChange(next: boolean) {
    if (pending) return
    if (next) {
      setQuantities(
        Object.fromEntries(openLines.map((line) => [line.index, String(line.remaining)])),
      )
    }
    setOpen(next)
  }

  function onConfirm(event: { preventDefault: () => void }) {
    event.preventDefault()
    const formData = new FormData()
    formData.set('orderId', orderId)
    formData.set('documentId', documentId)
    for (const [index, quantity] of Object.entries(quantities)) {
      formData.set(`quantity-${index}`, quantity)
    }
    run(formData, () => setOpen(false))
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost">
          Devolução
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Emitir NF-e de devolução?</AlertDialogTitle>
          <AlertDialogDescription>
            Uma NF-e de entrada devolve os produtos escolhidos, referenciando a venda. O estoque
            volta pela quantidade devolvida quando a SEFAZ autorizar.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-2">
          {openLines.map((line) => (
            <div key={line.index} className="flex items-center justify-between gap-3">
              <Label htmlFor={`${uid}-${line.index}`} className="flex flex-col">
                <span>{line.name}</span>
                <span className="text-caption text-muted-foreground">
                  Vendido {formatQuantity(line.sold)} · pode devolver{' '}
                  {formatQuantity(line.remaining)}
                </span>
              </Label>
              <Input
                autoComplete="off"
                id={`${uid}-${line.index}`}
                inputMode="decimal"
                className="w-24"
                value={quantities[line.index] ?? ''}
                disabled={pending}
                onChange={(event) =>
                  setQuantities((current) => ({ ...current, [line.index]: event.target.value }))
                }
              />
            </div>
          ))}
          {error ? <FieldError>{error}</FieldError> : null}
        </div>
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
