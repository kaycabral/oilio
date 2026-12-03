'use client'

import type { CatalogItemKind, Category, MemberOperation, StoredUnit } from '@/domain'
import { createCatalogItem } from '@/features/catalog/adapters/catalog.actions'
import {
  CatalogItemFormFields,
  useCatalogItemFormState,
} from '@/features/catalog/ui/CatalogItemForm'
import { CreateDialog, FieldError } from '@cbrl/design'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export function CatalogItemDialog({
  open,
  onOpenChange,
  kind,
  units,
  categories,
  memberOperations,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: CatalogItemKind
  units: StoredUnit[]
  categories: Category[]
  memberOperations: readonly MemberOperation[]
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const state = useCatalogItemFormState(kind, undefined, units, memberOperations)

  function onSubmit(formData: FormData) {
    setError(null)
    startTransition(async () => {
      const res = await createCatalogItem(formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success('Item criado')
      onOpenChange(false)
    })
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Novo item"
      description="Serviço ou produto do seu catálogo."
      onSubmit={onSubmit}
      canSubmit={state.canSubmit}
      pending={pending}
      submitLabel="Criar"
    >
      <CatalogItemFormFields
        state={state}
        units={units}
        categories={categories}
        memberOperations={memberOperations}
        refresh={() => undefined}
      />
      {error ? <FieldError>{error}</FieldError> : null}
    </CreateDialog>
  )
}
