'use client'

import type { CatalogItem, CatalogItemKind, Category, MemberOperation, StoredUnit } from '@/domain'
import { createCatalogItem, updateCatalogItem } from '@/features/catalog/adapters/catalog.actions'
import type { ProductFiscalMode } from '@/features/catalog/core/product-fiscal'
import type { ClassificationPeers } from '@/features/catalog/core/tax-classification'
import { ApplyClassificationDialog } from '@/features/catalog/ui/ApplyClassificationDialog'
import {
  CatalogItemFormFields,
  useCatalogItemFormState,
} from '@/features/catalog/ui/CatalogItemForm'
import { CreateDialog, FieldError } from '@cbrl/design'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export type CatalogItemDialogEdit = {
  item: CatalogItem
}

export function CatalogItemDialog({
  open,
  onOpenChange,
  kind,
  edit,
  units,
  categories,
  memberOperations,
  ncmRequired = false,
  fiscalMode = 'identification',
  measureUnitLocked = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: CatalogItemKind
  edit?: CatalogItemDialogEdit
  units: StoredUnit[]
  categories: Category[]
  memberOperations: readonly MemberOperation[]
  ncmRequired?: boolean
  fiscalMode?: ProductFiscalMode
  measureUnitLocked?: boolean
}) {
  const item = edit?.item
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [peers, setPeers] = useState<ClassificationPeers | null>(null)
  const state = useCatalogItemFormState(item?.kind ?? kind, item, units, memberOperations)

  function onSubmit(formData: FormData) {
    if (pending) return
    setError(null)
    startTransition(async () => {
      const res = item
        ? await updateCatalogItem(item.id, formData)
        : { ...(await createCatalogItem(formData)), peers: undefined }
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success(item ? 'Item atualizado' : 'Item criado')
      if (res.peers) {
        setPeers(res.peers)
        return
      }
      onOpenChange(false)
    })
  }

  if (peers) {
    return <ApplyClassificationDialog peers={peers} onDone={() => onOpenChange(false)} />
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title={item ? 'Editar item' : 'Novo item'}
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
        ncmRequired={ncmRequired}
        fiscalMode={fiscalMode}
        measureUnitLocked={measureUnitLocked}
      />
      {error ? <FieldError>{error}</FieldError> : null}
    </CreateDialog>
  )
}
