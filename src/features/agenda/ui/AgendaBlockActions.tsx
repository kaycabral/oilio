'use client'

import { removeQuickBlock } from '@/features/agenda/adapters/quick-block.actions'
import { blockLabel } from '@/features/agenda/core/quick-block'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { toast } from 'sonner'
import type { AgendaBlockPick } from './AgendaGrid'

/** @remarks What to do with a block made in a rush: turn it into the appointment it held, or free the time. */
export function AgendaBlockActions({
  block,
  professionalName,
  onClose,
  onConvert,
}: {
  block: AgendaBlockPick | null
  professionalName: string
  onClose: () => void
  onConvert: (block: AgendaBlockPick) => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function remove(target: AgendaBlockPick) {
    startTransition(async () => {
      const res = await removeQuickBlock(target.blockId)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success('Horário liberado')
      onClose()
      router.refresh()
    })
  }

  return (
    <AlertDialog
      open={block !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      {block ? (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{blockLabel(block.reason)}</AlertDialogTitle>
            <AlertDialogDescription>
              {block.startTime}–{block.endTime} · {professionalName}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => remove(block)}
              pending={pending}
              pendingLabel="Removendo…"
            >
              Remover bloqueio
            </Button>
            <Button onClick={() => onConvert(block)} disabled={pending}>
              Lançar atendimento
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      ) : null}
    </AlertDialog>
  )
}
