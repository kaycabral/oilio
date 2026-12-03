'use client'

import { DeleteAction } from '@/components/destructive/DeleteAction'
import type { CatalogItem, CatalogItemKind, Category, MemberOperation, StoredUnit } from '@/domain'
import {
  createCatalogItem,
  deleteCatalogItem,
  updateCatalogItem,
} from '@/features/catalog/adapters/catalog.actions'
import { catalogItemDeleteDescription } from '@/features/catalog/core/catalog-item-format'
import {
  CatalogItemFormFields,
  useCatalogItemFormState,
} from '@/features/catalog/ui/CatalogItemForm'
import { CreateDialog, FieldError } from '@cbrl/design'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export type CatalogItemDialogEdit = {
  item: CatalogItem
  canDelete: boolean
  removable: boolean
}

export function CatalogItemDialog({
  open,
  onOpenChange,
  kind,
  edit,
  units,
  categories,
  memberOperations,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: CatalogItemKind
  edit?: CatalogItemDialogEdit
  units: StoredUnit[]
  categories: Category[]
  memberOperations: readonly MemberOperation[]
}) {
  const item = edit?.item
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const state = useCatalogItemFormState(item?.kind ?? kind, item, units, memberOperations)

  function onSubmit(formData: FormData) {
    if (pending) return
    setError(null)
    startTransition(async () => {
      const res = item
        ? await updateCatalogItem(item.id, formData)
        : await createCatalogItem(formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success(item ? 'Item atualizado' : 'Item criado')
      onOpenChange(false)
    })
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title={item ? 'Editar item' : 'Novo item'}
      description={item ? item.name : 'Serviço ou produto do seu catálogo.'}
      onSubmit={onSubmit}
      canSubmit={state.canSubmit}
      pending={pending}
      submitLabel={item ? 'Salvar' : 'Criar'}
    >
      <CatalogItemFormFields
        state={state}
        item={item}
        units={units}
        categories={categories}
        memberOperations={memberOperations}
        refresh={() => undefined}
      />
      {error ? <FieldError>{error}</FieldError> : null}
      {item && edit?.canDelete ? (
        <div className="flex justify-start">
          <DeleteAction
            action={() => deleteCatalogItem(item.id)}
            title={`Excluir "${item.name}"?`}
            description={catalogItemDeleteDescription(edit.removable)}
            onDeleted={() => onOpenChange(false)}
          />
        </div>
      ) : null}
    </CreateDialog>
  )
}
