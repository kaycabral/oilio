'use client'

import {
  DEFAULT_MEASURE_UNIT,
  MEASURE_UNITS,
  MEASURE_UNIT_NAME,
  formatQuantity,
  type CatalogItemKind,
  type Category,
  type CommissionRule,
  type MeasureUnit,
  type StoredUnit,
} from '@/domain'
import type { ProductSuggestion } from '@/features/catalog/core/catalog-item-form'
import {
  COMMISSION_KIND_LABELS,
  commissionKindFor,
  formatCommissionInput,
  type CommissionKind,
} from '@/features/catalog/core/catalog-item-format'
import { ProductCodeField } from '@/features/catalog/ui/ProductCodeField'
import type { ProductCodeAutofill } from '@/features/catalog/ui/use-product-code-autofill'
import {
  Checkbox,
  Input,
  Label,
  SegmentedControl,
  SegmentedControlItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { useId, useState } from 'react'

import { ProductNameCombobox } from '@/features/catalog/ui/ProductNameCombobox'

const NO_CATEGORY = '__none'

export function CategoryPicker({
  categories,
  initialCategoryId,
}: {
  categories: Category[]
  initialCategoryId: string | null
}) {
  const uid = useId()
  const [value, setValue] = useState<string>(initialCategoryId ?? NO_CATEGORY)
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${uid}-catalog-category`}>Categoria</Label>
      <input type="hidden" name="categoryId" value={value === NO_CATEGORY ? '' : value} />
      <Select value={value} onValueChange={setValue}>
        <SelectTrigger id={`${uid}-catalog-category`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_CATEGORY}>Sem categoria</SelectItem>
          {categories.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {categories.length === 0 ? (
        <span className="text-muted-foreground text-xs">
          Nenhuma categoria cadastrada. Crie categorias na seção abaixo da lista do catálogo.
        </span>
      ) : null}
    </div>
  )
}

export function KindToggleFieldset({
  selectedKind,
  setSelectedKind,
  refresh,
}: {
  selectedKind: CatalogItemKind
  setSelectedKind: (k: CatalogItemKind) => void
  refresh: () => void
}) {
  return (
    <SegmentedControl
      className="w-full"
      role="radiogroup"
      aria-label="Tipo do item"
      value={selectedKind}
      onValueChange={(v) => {
        if (v !== 'service' && v !== 'product') return
        setSelectedKind(v)
        refresh()
      }}
    >
      <SegmentedControlItem value="service" className="flex-1">
        Serviço
      </SegmentedControlItem>
      <SegmentedControlItem value="product" className="flex-1">
        Produto
      </SegmentedControlItem>
    </SegmentedControl>
  )
}

export function VisibilityFieldset({
  activeLabel,
  activeDefault,
  publicVisibleDefault,
  priceOnRequestDefault,
  showPriceOnRequest = true,
}: {
  activeLabel: string
  activeDefault: boolean
  publicVisibleDefault: boolean
  priceOnRequestDefault: boolean
  showPriceOnRequest?: boolean
}) {
  const uid = useId()
  return (
    <>
      <label className="text-ui flex items-center gap-2">
        <Checkbox name="active" defaultChecked={activeDefault} />
        {activeLabel}
      </label>

      <label className="text-ui flex items-center gap-2">
        <Checkbox name="publicVisible" defaultChecked={publicVisibleDefault} />
        Exibir no catálogo público (landing /{`{slug}`})
      </label>

      {showPriceOnRequest ? (
        <div className="text-ui flex items-center gap-2">
          <Checkbox
            id={`${uid}-catalog-priceVisibility`}
            name="priceVisibility"
            value="on_request"
            defaultChecked={priceOnRequestDefault}
          />
          <Label htmlFor={`${uid}-catalog-priceVisibility`} className="font-normal">
            Preço "sob consulta" no catálogo público
          </Label>
        </div>
      ) : null}
    </>
  )
}

export function CommissionFieldset({ commission }: { commission: CommissionRule | null }) {
  const uid = useId()
  const [commissionKind, setCommissionKind] = useState<CommissionKind>(
    commissionKindFor(commission),
  )
  return (
    <fieldset className="border-border rounded-md border p-3">
      <legend className="text-ui px-1 font-medium">Comissão (padrão)</legend>
      <div className="flex gap-3 py-2">
        {(['none', 'percentage', 'fixed'] as const).map((k) => (
          <label key={k} className="text-ui flex items-center gap-2">
            <input
              type="radio"
              name="commissionKind"
              value={k}
              checked={commissionKind === k}
              onChange={() => setCommissionKind(k)}
            />
            {COMMISSION_KIND_LABELS[k]}
          </label>
        ))}
      </div>
      {commissionKind !== 'none' ? (
        <div className="flex flex-col gap-2 pt-1">
          <Label htmlFor={`${uid}-catalog-commissionValue`} className="text-ui font-medium">
            {commissionKind === 'percentage' ? 'Percentual (%)' : 'Valor (R$)'}
          </Label>
          <Input
            autoComplete="off"
            id={`${uid}-catalog-commissionValue`}
            name="commissionValue"
            type="text"
            inputMode="decimal"
            defaultValue={formatCommissionInput(commission)}
            required
          />
        </div>
      ) : null}
    </fieldset>
  )
}

export function CatalogNameField({
  defaultName,
  lockedValue,
  readOnly,
  required,
  isContribution,
  search,
  onClearFill,
}: {
  defaultName: string
  lockedValue: string | null
  readOnly: boolean
  required: boolean
  isContribution: boolean
  search?: {
    suggestions: readonly ProductSuggestion[]
    searching: boolean
    onQuery: (query: string) => void
    onSelect: (suggestion: ProductSuggestion) => void
    onCleared: () => void
    onDismiss: () => void
  }
  onClearFill?: () => void
}) {
  const uid = useId()
  const useCombobox = search != null && !readOnly
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${uid}-catalog-name`}>Nome</Label>
      {useCombobox ? (
        <ProductNameCombobox
          defaultName={defaultName}
          required={required}
          suggestions={search.suggestions}
          searching={search.searching}
          onQuery={search.onQuery}
          onSelect={search.onSelect}
          onCleared={search.onCleared}
          onDismiss={search.onDismiss}
        />
      ) : (
        <Input
          autoComplete="off"
          key={lockedValue ?? 'editable-name'}
          id={`${uid}-catalog-name`}
          name="name"
          defaultValue={lockedValue ?? defaultName}
          readOnly={readOnly}
          required={required}
          minLength={2}
          aria-describedby={isContribution ? `${uid}-catalog-name-hint` : undefined}
        />
      )}
      {readOnly && onClearFill ? (
        <button
          type="button"
          onClick={onClearFill}
          className="text-muted-foreground hover:text-foreground self-start text-xs underline"
        >
          Trocar produto
        </button>
      ) : null}
      {isContribution ? (
        <span id={`${uid}-catalog-name-hint`} className="text-muted-foreground text-xs">
          Dê um nome a este produto para cadastrá-lo.
        </span>
      ) : null}
    </div>
  )
}

export function ProductNameSection({
  isNewProduct,
  defaultName,
  autofill,
}: {
  isNewProduct: boolean
  defaultName: string
  autofill: ProductCodeAutofill
}) {
  const nameSearch = isNewProduct
    ? {
        suggestions: autofill.suggestions,
        searching: autofill.searching,
        onQuery: autofill.searchByName,
        onSelect: autofill.selectSuggestion,
        onCleared: autofill.clear,
        onDismiss: autofill.dismissSearch,
      }
    : undefined

  return (
    <>
      {isNewProduct ? (
        <ProductCodeField
          defaultValue=""
          state={autofill.state}
          pending={autofill.pending}
          onLookup={autofill.lookup}
          onCleared={autofill.clear}
        />
      ) : null}

      {autofill.referenceGtin14 !== null ? (
        <input type="hidden" name="gtin" value={autofill.referenceGtin14} />
      ) : null}

      <CatalogNameField
        defaultName={defaultName}
        lockedValue={autofill.filledName}
        readOnly={autofill.locked}
        required={autofill.nameRequired}
        isContribution={autofill.nameIsContribution}
        search={nameSearch}
        onClearFill={autofill.referenceGtin14 !== null ? autofill.clear : undefined}
      />
    </>
  )
}

export function PriceAndKindFields({
  isService,
  durationDefault,
  stockDefault,
  measureUnitDefault = DEFAULT_MEASURE_UNIT,
  measureUnitLocked = false,
  initialPrice,
  startingPrice = false,
  onStartingPriceChange,
}: {
  isService: boolean
  durationDefault: number
  stockDefault: number
  measureUnitDefault?: MeasureUnit
  measureUnitLocked?: boolean
  initialPrice: string
  startingPrice?: boolean
  onStartingPriceChange?: (startingPrice: boolean) => void
}) {
  const uid = useId()
  const priceLabel = (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${uid}-catalog-priceCents`}>Preço (R$)</Label>
      <Input
        autoComplete="off"
        id={`${uid}-catalog-priceCents`}
        name="priceCents"
        type="text"
        inputMode="decimal"
        defaultValue={initialPrice}
        placeholder="0,00"
        required
      />
    </div>
  )
  if (isService) {
    return (
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${uid}-catalog-durationMinutes`}>Duração (min)</Label>
          <Input
            autoComplete="off"
            id={`${uid}-catalog-durationMinutes`}
            name="durationMinutes"
            type="number"
            min={1}
            max={1440}
            defaultValue={durationDefault}
            required
          />
        </div>
        {priceLabel}
        <div className="text-ui col-span-2 flex items-center gap-2">
          <Checkbox
            id={`${uid}-catalog-startingPrice`}
            name="startingPrice"
            checked={startingPrice}
            onCheckedChange={(checked) => onStartingPriceChange?.(checked === true)}
          />
          <Label htmlFor={`${uid}-catalog-startingPrice`} className="font-normal">
            Preço "a partir de" (valor final definido na venda)
          </Label>
        </div>
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      {priceLabel}
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${uid}-catalog-measureUnit`}>Vendido por</Label>
        {measureUnitLocked ? (
          <>
            <input type="hidden" name="measureUnit" value={measureUnitDefault} />
            <Input
              autoComplete="off"
              id={`${uid}-catalog-measureUnit`}
              value={MEASURE_UNIT_NAME[measureUnitDefault]}
              readOnly
              aria-describedby={`${uid}-catalog-measureUnit-hint`}
            />
            <span id={`${uid}-catalog-measureUnit-hint`} className="text-muted-foreground text-xs">
              Definido pela base de produtos.
            </span>
          </>
        ) : (
          <Select name="measureUnit" defaultValue={measureUnitDefault} required>
            <SelectTrigger id={`${uid}-catalog-measureUnit`}>
              <SelectValue placeholder="Selecione…" />
            </SelectTrigger>
            <SelectContent>
              {MEASURE_UNITS.map((u) => (
                <SelectItem key={u} value={u}>
                  {MEASURE_UNIT_NAME[u]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${uid}-catalog-stock`}>Estoque atual</Label>
        <Input
          autoComplete="off"
          id={`${uid}-catalog-stock`}
          name="stock"
          type="text"
          inputMode="decimal"
          defaultValue={formatQuantity(stockDefault)}
          required
        />
      </div>
    </div>
  )
}

export function ResourcesOrSkuField({
  isService,
  requiredResourcesDefault,
  skuDefault,
  codeDefault,
  ncmDefault = '',
  ncmRequired = false,
  showNcm = true,
}: {
  isService: boolean
  requiredResourcesDefault: string
  skuDefault: string
  codeDefault?: string
  ncmDefault?: string
  ncmRequired?: boolean
  showNcm?: boolean
}) {
  const uid = useId()
  if (isService) {
    return (
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${uid}-catalog-requiredResources`}>Recursos necessários</Label>
        <Input
          autoComplete="off"
          id={`${uid}-catalog-requiredResources`}
          name="requiredResources"
          defaultValue={requiredResourcesDefault}
          placeholder="Separados por vírgula (cadeira-01, secador, …)"
        />
      </div>
    )
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${uid}-catalog-sku`}>SKU</Label>
        <Input
          autoComplete="off"
          id={`${uid}-catalog-sku`}
          name="sku"
          defaultValue={skuDefault}
          placeholder={codeDefault ? `Sem SKU, a nota usa o código ${codeDefault}` : 'Opcional'}
        />
      </div>
      {showNcm ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${uid}-catalog-ncm`}>NCM</Label>
          <Input
            autoComplete="off"
            id={`${uid}-catalog-ncm`}
            name="ncm"
            inputMode="numeric"
            maxLength={10}
            defaultValue={ncmDefault}
            placeholder={
              ncmRequired ? 'Obrigatório: a empresa emite nota fiscal' : 'Para a nota fiscal'
            }
          />
        </div>
      ) : null}
    </div>
  )
}

export function NoUnitsNotice({ units }: { units: StoredUnit[] }) {
  if (units.length > 0) return null
  return (
    <p className="text-destructive text-ui">
      Cadastre ao menos uma unidade em <strong>Unidades</strong> antes de criar itens.
    </p>
  )
}
