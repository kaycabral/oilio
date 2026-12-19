'use client'

import { EmptyState } from '@cbrl/design'
import { Store } from 'lucide-react'
import { useState } from 'react'
import { UnitCreateDialog } from './UnitCreateDialog'

/** @remarks The empty state of a screen that needs a unit: its one action opens the unit dialog. */
export function NewUnitEmptyState({
  icon = <Store />,
  title,
  description,
}: {
  icon?: React.ReactNode
  title: string
  description: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <EmptyState
        icon={icon}
        title={title}
        description={description}
        action={{ label: 'Nova unidade', onClick: () => setOpen(true) }}
      />
      {open ? <UnitCreateDialog open onOpenChange={setOpen} /> : null}
    </>
  )
}
