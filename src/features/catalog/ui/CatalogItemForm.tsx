'use client'

import type { CatalogItem, CatalogItemKind, Category, MemberOperation, StoredUnit } from '@/domain'
import { isCatalogProduct, isCatalogService, measureUnitOf, stockAt, stockUnitFor } from '@/domain'
import { formatCents } from '@/features/catalog/core/catalog-item-format'
import {
  CategoryPicker,
  CommissionFieldset,
  KindToggleFieldset,
  NoUnitsNotice,
  PriceAndKindFields,
  ProductNameSection,
  ResourcesOrSkuField,
  VisibilityFieldset,
} from '@/features/catalog/ui/CatalogItemFields'
import { UnitOverridesFieldset } from '@/features/catalog/ui/CatalogUnitOverrides'
import { ProductFiscalFields } from '@/features/catalog/ui/ProductFiscalFields'
import { ServiceFiscalFields } from '@/features/catalog/ui/ServiceFiscalFields'
import { ServiceProfessionalsField } from '@/features/catalog/ui/ServiceProfessionalsField'
import {
  useCatalogUnitScope,
  type CatalogUnitScope,
} from '@/features/catalog/ui/use-catalog-unit-scope'
import {
  useProductCodeAutofill,
  type ProductCodeAutofill,
} from '@/features/catalog/ui/use-product-code-autofill'
import { useOrg } from '@/shared/org/org-context'
import { useState } from 'react'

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
    canSubmit: item != null || units.length > 0,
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
  const { activeUnitId } = useOrg()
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
        stockDefault={
          productItem ? stockAt(productItem, stockUnitFor(productItem.unitIds, activeUnitId)) : 0
        }
        measureUnitDefault={productItem ? measureUnitOf(productItem) : undefined}
        initialPrice={item != null ? formatCents(item.priceCents) : ''}
      />

      <CommissionFieldset commission={item?.commission ?? null} />

      {isEdit ? null : <NoUnitsNotice units={units} />}

      {scope.overrideUnitIds.length > 0 ? (
        <UnitOverridesFieldset
          units={units}
          overrideUnitIds={scope.overrideUnitIds}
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
          unitIds={scope.professionalUnitIds}
          selected={state.professionals}
          onChange={state.setProfessionals}
        />
      ) : null}

      <ResourcesOrSkuField
        isService={isService}
        requiredResourcesDefault={serviceItem?.requiredResources.join(', ') ?? ''}
        skuDefault={productItem?.sku ?? ''}
        ncmDefault={productItem?.ncm ?? ''}
      />

      {isService ? (
        <ServiceFiscalFields service={serviceItem ?? null} />
      ) : (
        <ProductFiscalFields product={productItem ?? null} />
      )}

      <VisibilityFieldset
        activeLabel={activeLabel}
        activeDefault={item?.active ?? true}
        publicVisibleDefault={item?.publicVisible ?? false}
        priceOnRequestDefault={item?.priceVisibility === 'on_request'}
      />
    </>
  )
}
