'use client'

import { Button } from '@cbrl/design'
import { useState } from 'react'
import { UnitCreateDialog } from './UnitCreateDialog'

export function NewUnitButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        Nova unidade
      </Button>
      {open ? <UnitCreateDialog open onOpenChange={setOpen} /> : null}
    </>
  )
}
