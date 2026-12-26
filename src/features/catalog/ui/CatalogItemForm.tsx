'use client'

import type {
  CatalogItem,
  CatalogItemKind,
  CatalogProductItem,
  CatalogServiceItem,
  Category,
  MemberOperation,
  StoredUnit,
} from '@/domain'
import { isCatalogProduct, isCatalogService, measureUnitOf, stockAt } from '@/domain'
import { formatCents } from '@/features/catalog/core/catalog-item-format'
import type { ProductFiscalMode } from '@/features/catalog/core/product-fiscal'
import {
  CategoryPicker,
  KindToggleFieldset,
  NoUnitsNotice,
  PriceAndKindFields,
  ProductNameSection,
  ResourcesOrSkuField,
  VisibilityFieldset,
} from '@/features/catalog/ui/CatalogItemFields'
import { CommissionFieldset } from '@/features/catalog/ui/CommissionFieldset'
import { ProductBarcodeField } from '@/features/catalog/ui/ProductBarcodeField'
import { ProductFiscalFields } from '@/features/catalog/ui/ProductFiscalFields'
import { ServiceFiscalFields } from '@/features/catalog/ui/ServiceFiscalFields'
import { ServiceProfessionalsField } from '@/features/catalog/ui/ServiceProfessionalsField'
import {
  useProductCodeAutofill,
  type ProductCodeAutofill,
} from '@/features/catalog/ui/use-product-code-autofill'
import { useOrg } from '@/shared/org/org-context'
import { useState } from 'react'

export type CatalogItemFormState = {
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
  ncmRequired = false,
  fiscalMode = 'identification',
  measureUnitLocked = false,
}: {
  state: CatalogItemFormState
  item?: CatalogItem
  units: StoredUnit[]
  categories: Category[]
  memberOperations: readonly MemberOperation[]
  refresh: () => void
  ncmRequired?: boolean
  fiscalMode?: ProductFiscalMode
  measureUnitLocked?: boolean
}) {
  const { autofill, selectedKind } = state
  const { activeUnitId } = useOrg()
  const isEdit = item != null
  const resolvedKind: CatalogItemKind = isEdit ? item.kind : selectedKind
  const isService = resolvedKind === 'service'
  const serviceItem = item != null && isCatalogService(item) ? item : undefined
  const productItem = item != null && isCatalogProduct(item) ? item : undefined
  const [startingPrice, setStartingPrice] = useState(item?.priceVisibility === 'starting_at')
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

      {productItem?.gtin14 ? <ProductBarcodeField gtin14={productItem.gtin14} /> : null}

      <CategoryPicker categories={categories} initialCategoryId={item?.categoryId ?? null} />

      <PriceAndKindFields
        isService={isService}
        durationDefault={serviceItem?.durationMinutes ?? 30}
        stockDefault={productItem ? stockAt(productItem, productItem.unitId) : 0}
        measureUnitDefault={productItem ? measureUnitOf(productItem) : undefined}
        measureUnitLocked={measureUnitLocked}
        initialPrice={item != null ? formatCents(item.priceCents) : ''}
        startingPrice={startingPrice}
        onStartingPriceChange={setStartingPrice}
      />

      <CommissionFieldset
        commission={item?.commission ?? null}
        minTotal={isService ? undefined : { cents: productItem?.commissionMinTotalCents ?? null }}
      />

      {isEdit ? null : <NoUnitsNotice units={units} />}

      {isService ? (
        <ServiceProfessionalsField
          memberOperations={memberOperations}
          unitId={item?.unitId ?? activeUnitId}
          selected={state.professionals}
          onChange={state.setProfessionals}
        />
      ) : null}

      <ResourcesOrSkuField
        isService={isService}
        requiredResourcesDefault={serviceItem?.requiredResources.join(', ') ?? ''}
        skuDefault={productItem?.sku ?? ''}
        codeDefault={productItem?.code}
        ncmDefault={productItem?.ncm ?? ''}
        ncmRequired={ncmRequired}
        showNcm={fiscalMode !== 'hidden'}
      />

      <ItemFiscalFields
        isService={isService}
        serviceItem={serviceItem}
        productItem={productItem}
        fiscalMode={fiscalMode}
      />

      <VisibilityFieldset
        activeLabel={activeLabel}
        activeDefault={item?.active ?? true}
        publicVisibleDefault={item?.publicVisible ?? false}
        priceOnRequestDefault={item?.priceVisibility === 'on_request'}
        showPriceOnRequest={!(isService && startingPrice)}
      />
    </>
  )
}

function ItemFiscalFields({
  isService,
  serviceItem,
  productItem,
  fiscalMode,
}: {
  isService: boolean
  serviceItem: CatalogServiceItem | undefined
  productItem: CatalogProductItem | undefined
  fiscalMode: ProductFiscalMode
}) {
  if (isService) return <ServiceFiscalFields service={serviceItem ?? null} />
  if (fiscalMode === 'hidden') return null
  return <ProductFiscalFields product={productItem ?? null} />
}
