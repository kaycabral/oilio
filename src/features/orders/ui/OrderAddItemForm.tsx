'use client'

import { SearchCombobox, type SearchComboboxOption } from '@/components/search-combobox'
import { addItemToOrder } from '@/features/orders/adapters/orders.actions'
import {
  attributionLabel,
  clampQuantity,
  type CatalogOption,
} from '@/features/orders/core/order-detail-format'
import type { OrgMember } from '@/shared/org/membership'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Button,
  Field,
  FieldError,
  FieldLabel,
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
import { toast } from 'sonner'

function optionKey(option: Pick<CatalogOption, 'kind' | 'id'>): string {
  return `${option.kind}:${option.id}`
}

export function OrderAddItemForm({
  orderId,
  catalogOptions,
  members,
  defaultUserId,
  pending,
  onPending,
  onDone,
}: {
  orderId: string
  catalogOptions: CatalogOption[]
  members: OrgMember[]
  defaultUserId: string
  pending: boolean
  onPending: (cb: () => void | Promise<void>) => void
  onDone: () => void
}) {
  const [selectedKey, setSelectedKey] = useState('')
  const [attributedUserId, setAttributedUserId] = useState(defaultUserId)
  const [error, setError] = useState<string | null>(null)
  const [quantity, setQuantity] = useState(1)
  const selected = catalogOptions.find((o) => optionKey(o) === selectedKey) ?? null
  const isService = selected?.kind === 'service'
  const attributionFieldLabel = selected ? attributionLabel(selected.kind) : 'Profissional'
  const effectiveQuantity = clampQuantity(quantity, isService)

  const options = useMemo<SearchComboboxOption[]>(
    () =>
      catalogOptions.map((o) => ({
        value: optionKey(o),
        label: o.name,
        detail: `${o.kind === 'service' ? 'Serviço' : 'Produto'} · ${formatBRLFromCents(o.priceCents)}`,
        keywords: o.code ? [o.code] : [],
      })),
    [catalogOptions],
  )

  function pick(key: string) {
    setSelectedKey(key)
    setError(null)
    if (key.startsWith('service:')) setQuantity(1)
  }

  function onSubmit() {
    if (pending) return
    setError(null)
    if (!selected) {
      setError('Selecione um item do catálogo')
      return
    }
    const formData = new FormData()
    formData.set('kind', selected.kind)
    formData.set('refId', selected.id)
    formData.set('quantity', String(effectiveQuantity))
    formData.set('displayedPriceCents', String(selected.priceCents))
    formData.set('attributedUserId', attributedUserId)
    onPending(async () => {
      const res = await addItemToOrder(orderId, formData)
      if (!res.ok) {
        setError(res.error)
        toast.error(res.error)
        return
      }
      if (res.coverageNotice) toast.warning(res.coverageNotice)
      setSelectedKey('')
      setQuantity(1)
      onDone()
    })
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
      <Field className="sm:col-span-1">
        <FieldLabel htmlFor="add-item-attribution">{attributionFieldLabel}</FieldLabel>
        <Select value={attributedUserId} onValueChange={setAttributedUserId}>
          <SelectTrigger id="add-item-attribution" className="w-full">
            <SelectValue placeholder="Selecione…" />
          </SelectTrigger>
          <SelectContent>
            {members.map((m) => (
              <SelectItem key={m.userId} value={m.userId}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="add-item-quantity">Qtd.</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={isService || effectiveQuantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Diminuir quantidade"
            >
              <Minus aria-hidden="true" />
            </Button>
          </InputGroupAddon>
          <InputGroupInput
            id="add-item-quantity"
            type="number"
            min={1}
            max={999}
            value={effectiveQuantity}
            onChange={(e) => setQuantity(Number(e.target.value) || 1)}
            disabled={isService}
            className="text-center tabular-nums"
            aria-label="Quantidade"
          />
          <InputGroupAddon align="inline-end">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={isService || effectiveQuantity >= 999}
              onClick={() => setQuantity((q) => Math.min(999, q + 1))}
              aria-label="Aumentar quantidade"
            >
              <Plus aria-hidden="true" />
            </Button>
          </InputGroupAddon>
        </InputGroup>
      </Field>
      <Button
        type="submit"
        className="self-end"
        disabled={!selected}
        pending={pending}
        pendingLabel="Adicionando…"
      >
        <Plus aria-hidden="true" />
        Adicionar item
      </Button>
      {error ? <FieldError className="sm:col-span-3">{error}</FieldError> : null}
    </form>
  )
}
