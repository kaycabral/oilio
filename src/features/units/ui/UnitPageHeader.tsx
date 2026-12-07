'use client'

import type { Unit } from '@/domain'
import { UnitEditDialog } from '@/features/units/ui/UnitEditDialog'
import { Button, PageHeader } from '@cbrl/design'
import { Pencil } from 'lucide-react'
import { useState } from 'react'

export function UnitPageHeader({ unit }: { unit: Unit }) {
  const [editing, setEditing] = useState(false)
  return (
    <>
      <PageHeader
        title={unit.name}
        actions={
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden />
            Editar
          </Button>
        }
      />
      {editing ? (
        <UnitEditDialog
          key={unit.updatedAt}
          unit={unit}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(false)
          }}
        />
      ) : null}
    </>
  )
}
