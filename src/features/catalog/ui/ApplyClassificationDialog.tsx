'use client'

import {
  applyClassificationToPeers,
  type ApplyClassificationState,
} from '@/features/catalog/adapters/tax-classification.actions'
import {
  describeClassification,
  peersPrompt,
  type ClassificationPeers,
} from '@/features/catalog/core/tax-classification'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  SubmitButton,
} from '@cbrl/design'
import { useActionState, useEffect } from 'react'
import { toast } from 'sonner'

const INITIAL: ApplyClassificationState = { ok: false }

export function ApplyClassificationDialog({
  peers,
  onDone,
}: {
  peers: ClassificationPeers
  onDone: () => void
}) {
  const [state, action] = useActionState(applyClassificationToPeers, INITIAL)
  useEffect(() => {
    if (!state.ok) return
    toast.success(state.message ?? 'Classificação aplicada')
    onDone()
  }, [state, onDone])
  const label = peers.count === 1 ? 'Aplicar a 1 produto' : `Aplicar a ${peers.count} produtos`
  return (
    <AlertDialog open onOpenChange={(open) => (open ? undefined : onDone())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Corrigir os produtos iguais?</AlertDialogTitle>
          <AlertDialogDescription>
            {peersPrompt(peers.count, peers.from.ncm)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <dl className="text-ui grid gap-1">
          <dt className="text-muted-foreground">De</dt>
          <dd>{describeClassification(peers.from)}</dd>
          <dt className="text-muted-foreground">Para</dt>
          <dd>{describeClassification(peers.to)}</dd>
        </dl>
        <form action={action} className="contents">
          <input type="hidden" name="from" value={JSON.stringify(peers.from)} />
          <input type="hidden" name="to" value={JSON.stringify(peers.to)} />
          <input type="hidden" name="exceptId" value={peers.exceptId} />
          {state.error ? <p className="text-destructive text-ui">{state.error}</p> : null}
          <AlertDialogFooter>
            <Button type="button" variant="outline" onClick={onDone}>
              Só este
            </Button>
            <SubmitButton pendingLabel="Aplicando…">{label}</SubmitButton>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}
