'use client'

import { SheetDialogContent } from '@/components/sheet-dialog-content'
import { defaultFirstUnitHours } from '@/features/units/core/unit-defaults'
import { DiscardConfirmDialog, UnitCreateWizard } from '@/features/units/ui/UnitCreateWizard'
import { Button, Dialog, DialogTrigger } from '@cbrl/design'
import { useLayoutEffect, useState } from 'react'

export function UnitFormDialog({
  open: controlledOpen,
  onOpenChange: onControlledOpenChange,
}: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
} = {}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const controlled = controlledOpen !== undefined
  const open = controlled ? controlledOpen : uncontrolledOpen
  const setOpen = (next: boolean) => {
    if (!controlled) setUncontrolledOpen(next)
    onControlledOpenChange?.(next)
  }
  const [dirty, setDirty] = useState(false)
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)

  useLayoutEffect(
    () => () => {
      setOpen(false)
      setDirty(false)
      setConfirmingDiscard(false)
    },
    [],
  )

  function onOpenChange(next: boolean) {
    if (!next && dirty) {
      setConfirmingDiscard(true)
      return
    }
    setOpen(next)
    if (!next) setDirty(false)
  }

  function discard() {
    setConfirmingDiscard(false)
    setOpen(false)
    setDirty(false)
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        {controlled ? null : (
          <DialogTrigger asChild>
            <Button variant="secondary" size="sm">
              + Nova unidade
            </Button>
          </DialogTrigger>
        )}
        <SheetDialogContent
          title="Nova unidade"
          description="Onde você atende. Você pode editar depois."
          className="sm:max-w-lg"
        >
          <UnitCreateWizard
            defaults={{ businessHours: defaultFirstUnitHours() }}
            onDirtyChange={setDirty}
          />
        </SheetDialogContent>
      </Dialog>
      <DiscardConfirmDialog
        open={confirmingDiscard}
        onOpenChange={setConfirmingDiscard}
        onDiscard={discard}
      />
    </>
  )
}
