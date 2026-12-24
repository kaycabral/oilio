'use client'

import { SearchCombobox, type SearchComboboxOption } from '@/components/search-combobox'
import {
  DEFAULT_MEASURE_UNIT,
  MAX_ITEM_QUANTITY,
  MEASURE_UNIT_SYMBOL,
  formatQuantity,
  formatQuantityWithUnit,
  parseQuantityInput,
  type OrderItemKind,
} from '@/domain'
import {
  DEFAULT_SCALE_LAYOUT,
  matchScaleLabel,
  type ScaleLabelLayout,
} from '@/domain/utils/scale-label'
import {
  attributionFieldLabel,
  clampQuantity,
  type CatalogOption,
} from '@/features/orders/core/order-detail-format'
import type { DraftItem } from '@/features/orders/core/order-draft'
import { pickAttributedUserId } from '@/features/orders/core/order-helpers'
import type { OrgMember } from '@/shared/org/membership'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Button,
  Field,
  FieldError,
  FieldLabel,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { Minus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'

function optionKey(option: Pick<CatalogOption, 'kind' | 'id'>): string {
  return `${option.kind}:${option.id}`
}

export function OrderAddItemForm({
  catalogOptions,
  members,
  serviceMembers,
  defaultUserId,
  productUserId,
  onAdd,
  scaleLayout = DEFAULT_SCALE_LAYOUT,
}: {
  catalogOptions: CatalogOption[]
  members: OrgMember[]
  serviceMembers: OrgMember[]
  defaultUserId: string
  productUserId?: string
  onAdd: (item: DraftItem) => void
  scaleLayout?: ScaleLabelLayout
}) {
  const [selectedKey, setSelectedKey] = useState('')
  const [lastKind, setLastKind] = useState<OrderItemKind | null>(null)
  const [chosenUserId, setChosenUserId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [quantityText, setQuantityText] = useState('1')
  const selected = catalogOptions.find((o) => optionKey(o) === selectedKey) ?? null
  const isService = selected?.kind === 'service'
  const candidates = isService ? serviceMembers : members
  const sellerDefault = isService ? defaultUserId : (productUserId ?? defaultUserId)
  const effectiveAttributedUserId = pickAttributedUserId(candidates, chosenUserId ?? sellerDefault)
  const unit = selected?.measureUnit ?? DEFAULT_MEASURE_UNIT
  const fieldLabel = attributionFieldLabel(
    selected?.kind ?? lastKind,
    catalogOptions.map((o) => o.kind),
  )
  const effectiveQuantity = clampQuantity(parseQuantityInput(quantityText) ?? 1, isService, unit)

  function stepQuantity(delta: number) {
    setQuantityText(formatQuantity(clampQuantity(effectiveQuantity + delta, isService, unit)))
  }

  const options = useMemo<SearchComboboxOption[]>(
    () =>
      catalogOptions.map((o) => ({
        value: optionKey(o),
        label: o.name,
        detail: `${o.kind === 'service' ? 'Serviço' : 'Produto'} · ${o.startingPrice ? 'a partir de ' : ''}${formatBRLFromCents(o.priceCents)}${o.measureUnit === DEFAULT_MEASURE_UNIT ? '' : `/${MEASURE_UNIT_SYMBOL[o.measureUnit]}`}`,
        keywords: [o.code, o.barcode].filter((k): k is string => k !== null),
      })),
    [catalogOptions],
  )

  function pick(key: string) {
    setSelectedKey(key)
    setError(null)
    if (key.startsWith('service:')) setQuantityText('1')
  }

  function readScaleLabel(value: string) {
    if (value.trim().length < 13) return
    const products = catalogOptions.filter((o) => o.kind === 'product')
    const match = matchScaleLabel(value, scaleLayout, products)
    if (!match) {
      setError('Etiqueta da balança não reconhecida')
      return
    }
    setSelectedKey(optionKey(match.option))
    setQuantityText(formatQuantity(match.quantity))
    setError(null)
  }

  function onSubmit() {
    setError(null)
    if (!selected) {
      setError('Selecione um item do catálogo')
      return
    }
    if (!effectiveAttributedUserId) {
      setError('Nenhum profissional desta unidade executa serviços')
      return
    }
    onAdd({
      key: `new-${crypto.randomUUID()}`,
      persistedId: null,
      kind: selected.kind,
      refId: selected.id,
      name: selected.name,
      unitPriceCents: selected.priceCents,
      startingPriceCents: selected.startingPrice ? selected.priceCents : null,
      priceConfirmed: false,
      quantity: effectiveQuantity,
      measureUnit: selected.kind === 'product' ? selected.measureUnit : null,
      attributedUserId: effectiveAttributedUserId,
      ...(selected.kind === 'product' && chosenUserId === null ? { autoSeller: true } : {}),
      coverage: null,
      commission: null,
    })
    setLastKind(selected.kind)
    setChosenUserId(null)
    setSelectedKey('')
    setQuantityText('1')
  }

  return (
    <form
      action={onSubmit}
      aria-label="Adicionar item"
      className="bg-muted/40 grid gap-3 rounded-lg p-3 sm:grid-cols-[minmax(0,1fr)_10rem_8rem]"
    >
      <Field className="sm:col-span-3">
        <FieldLabel htmlFor="add-item-catalog">Item do catálogo</FieldLabel>
        <SearchCombobox
          id="add-item-catalog"
          name="catalogItem"
          options={options}
          value={selectedKey}
          onValueChange={pick}
          placeholder={options.length === 0 ? 'Catálogo vazio' : 'Buscar serviço ou produto…'}
          searchPlaceholder="Nome ou código"
          emptyLabel="Nenhum item encontrado."
        />
      </Field>
      <Field className="sm:col-span-3">
        <FieldLabel htmlFor="add-item-scale">Etiqueta da balança</FieldLabel>
        <Input
          autoComplete="off"
          id="add-item-scale"
          inputMode="numeric"
          maxLength={13}
          placeholder="Bipe a etiqueta de um produto pesado"
          onChange={(e) => readScaleLabel(e.target.value)}
        />
      </Field>
      <Field className="sm:col-span-1">
        <FieldLabel htmlFor="add-item-attribution">{fieldLabel}</FieldLabel>
        <Select value={effectiveAttributedUserId} onValueChange={setChosenUserId}>
          <SelectTrigger id="add-item-attribution" className="w-full">
            <SelectValue placeholder="Selecione…" />
          </SelectTrigger>
          <SelectContent>
            {candidates.map((m) => (
              <SelectItem key={m.userId} value={m.userId}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="add-item-quantity">
          {unit === DEFAULT_MEASURE_UNIT ? 'Qtd.' : `Qtd. (${MEASURE_UNIT_SYMBOL[unit]})`}
        </FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={isService || effectiveQuantity <= 1}
              onClick={() => stepQuantity(-1)}
              aria-label="Diminuir quantidade"
            >
              <Minus aria-hidden="true" />
            </Button>
          </InputGroupAddon>
          <InputGroupInput
            autoComplete="off"
            id="add-item-quantity"
            inputMode="decimal"
            value={isService ? '1' : quantityText}
            onChange={(e) => setQuantityText(e.target.value)}
            onBlur={() => setQuantityText(formatQuantity(effectiveQuantity))}
            title={formatQuantityWithUnit(effectiveQuantity, unit)}
            disabled={isService}
            className="text-center tabular-nums"
            aria-label="Quantidade"
          />
          <InputGroupAddon align="inline-end">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={isService || effectiveQuantity >= MAX_ITEM_QUANTITY}
              onClick={() => stepQuantity(1)}
              aria-label="Aumentar quantidade"
            >
              <Plus aria-hidden="true" />
            </Button>
          </InputGroupAddon>
        </InputGroup>
      </Field>
      <Button type="submit" className="self-end" disabled={!selected}>
        <Plus aria-hidden="true" />
        Adicionar item
      </Button>
      {error ? <FieldError className="sm:col-span-3">{error}</FieldError> : null}
    </form>
  )
}
