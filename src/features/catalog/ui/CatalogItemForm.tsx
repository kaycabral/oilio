'use client'

import { DeleteAction } from '@/components/destructive/DeleteAction'
import type { CatalogItem, CatalogItemKind, Category, MemberOperation, StoredUnit } from '@/domain'
import { isCatalogProduct, isCatalogService } from '@/domain'
import { deleteCatalogItem, updateCatalogItem } from '@/features/catalog/adapters/catalog.actions'
import {
  catalogItemDeleteDescription,
  formatCents,
} from '@/features/catalog/core/catalog-item-format'
import {
  CategoryPicker,
  CommissionFieldset,
  KindToggleFieldset,
  PriceAndKindFields,
  ProductNameSection,
  ResourcesOrSkuField,
  UnitScopeFieldset,
  VisibilityFieldset,
} from '@/features/catalog/ui/CatalogItemFields'
import { UnitOverridesFieldset } from '@/features/catalog/ui/CatalogUnitOverrides'
import { ServiceProfessionalsField } from '@/features/catalog/ui/ServiceProfessionalsField'
import {
  useCatalogUnitScope,
  type CatalogUnitScope,
} from '@/features/catalog/ui/use-catalog-unit-scope'
import {
  useProductCodeAutofill,
  type ProductCodeAutofill,
} from '@/features/catalog/ui/use-product-code-autofill'
import { useFormValidity } from '@/hooks/use-form-validity'
import { useOrg } from '@/shared/org/org-context'
import { Button, FieldError } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export type CatalogItemFormState = {
  scope: CatalogUnitScope
  autofill: ProductCodeAutofill
  selectedKind: CatalogItemKind
  changeKind: (next: CatalogItemKind) => void
  professionals: Set<string>
  setProfessionals: (next: Set<string>) => void
  canSubmit: boolean
}

export function useCatalogItemFormState(
  kind: CatalogItemKind,
  item: CatalogItem | undefined,
  units: StoredUnit[],
  memberOperations: readonly MemberOperation[],
): CatalogItemFormState {
  const { activeUnitId } = useOrg()
  const scope = useCatalogUnitScope(item, units, activeUnitId)
  const autofill = useProductCodeAutofill()
  const [selectedKind, setSelectedKind] = useState<CatalogItemKind>(item?.kind ?? kind)
  const [professionals, setProfessionals] = useState<Set<string>>(
    () =>
      new Set(
        item == null
          ? []
          : memberOperations
              .filter((p) => (p.catalogServiceIds ?? []).includes(item.id))
              .map((p) => p.id),
      ),
  )

  function changeKind(next: CatalogItemKind): void {
    setSelectedKind(next)
    autofill.reset()
  }

  return {
    scope,
    autofill,
    selectedKind,
    changeKind,
    professionals,
    setProfessionals,
    canSubmit: scope.selectedUnitIds.size > 0,
  }
}

export function CatalogItemFormFields({
  state,
  item,
  units,
  categories,
  memberOperations,
  refresh,
}: {
  state: CatalogItemFormState
  item?: CatalogItem
  units: StoredUnit[]
  categories: Category[]
  memberOperations: readonly MemberOperation[]
  refresh: () => void
}) {
  const { scope, autofill, selectedKind } = state
  const isEdit = item != null
  const resolvedKind: CatalogItemKind = isEdit ? item.kind : selectedKind
  const isService = resolvedKind === 'service'
  const serviceItem = item != null && isCatalogService(item) ? item : undefined
  const productItem = item != null && isCatalogProduct(item) ? item : undefined
  const activeLabel = isService
    ? 'Ativo (visível em agendamentos)'
    : 'Ativo (disponível para venda)'

  return (
    <>
      <input type="hidden" name="kind" value={resolvedKind} />

      {isEdit ? null : (
        <KindToggleFieldset
          selectedKind={selectedKind}
          setSelectedKind={state.changeKind}
          isService={isService}
          refresh={refresh}
        />
      )}

      <ProductNameSection
        isNewProduct={!isEdit && !isService}
        defaultName={item?.name ?? ''}
        autofill={autofill}
      />

      <CategoryPicker categories={categories} initialCategoryId={item?.categoryId ?? null} />

      <PriceAndKindFields
        isService={isService}
        durationDefault={serviceItem?.durationMinutes ?? 30}
        stockDefault={productItem?.stock ?? 0}
        initialPrice={item != null ? formatCents(item.priceCents) : ''}
      />

      <CommissionFieldset commission={item?.commission ?? null} />

      <UnitScopeFieldset
        units={units}
        selectedUnitIds={scope.selectedUnitIds}
        toggleUnit={scope.toggleUnit}
      />

      {units.length > 1 && scope.selectedUnitIds.size > 0 ? (
        <UnitOverridesFieldset
          units={units}
          selectedUnitIds={scope.selectedUnitIds}
          overrides={scope.overrides}
          setOverride={scope.setOverride}
          overridesOpen={scope.overridesOpen}
          setOverridesOpen={scope.setOverridesOpen}
          isService={isService}
        />
      ) : null}

      {isService ? (
        <ServiceProfessionalsField
          memberOperations={memberOperations}
          unitIds={scope.selectedUnitIds}
          selected={state.professionals}
          onChange={state.setProfessionals}
        />
      ) : null}

      <ResourcesOrSkuField
        isService={isService}
        requiredResourcesDefault={serviceItem?.requiredResources.join(', ') ?? ''}
        skuDefault={productItem?.sku ?? ''}
      />

      <VisibilityFieldset
        activeLabel={activeLabel}
        activeDefault={item?.active ?? true}
        publicVisibleDefault={item?.publicVisible ?? false}
        priceOnRequestDefault={item?.priceVisibility === 'on_request'}
      />
    </>
  )
}

export function CatalogItemForm({
  item,
  units,
  categories,
  memberOperations,
  canDelete,
  removable,
}: {
  item: CatalogItem
  units: StoredUnit[]
  categories: Category[]
  memberOperations: readonly MemberOperation[]
  canDelete: boolean
  removable: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const { formRef, isValid, refresh } = useFormValidity()
  const state = useCatalogItemFormState(item.kind, item, units, memberOperations)

  function onSubmit(formData: FormData) {
    if (pending) return
    setError(null)
    startTransition(async () => {
      const res = await updateCatalogItem(item.id, formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success('Item atualizado')
      router.push('/catalog')
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <form
        ref={formRef}
        action={onSubmit}
        onInput={refresh}
        onChange={refresh}
        className="flex flex-col gap-3"
      >
        <CatalogItemFormFields
          state={state}
          item={item}
          units={units}
          categories={categories}
          memberOperations={memberOperations}
          refresh={refresh}
        />
        {error ? <FieldError>{error}</FieldError> : null}
        <div className="flex justify-end pt-2">
          <Button
            type="submit"
            disabled={!isValid || !state.canSubmit}
            pending={pending}
            pendingLabel="Salvando…"
          >
            Salvar
          </Button>
        </div>
      </form>
      {canDelete ? (
        <div className="flex justify-start">
          <DeleteAction
            action={() => deleteCatalogItem(item.id)}
            title={`Excluir "${item.name}"?`}
            description={catalogItemDeleteDescription(removable)}
            onDeleted={() => router.push('/catalog')}
          />
        </div>
      ) : null}
    </div>
  )
}
