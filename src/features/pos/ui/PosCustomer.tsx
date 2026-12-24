'use client'

import { SearchCombobox, type SearchComboboxOption } from '@/components/search-combobox'
import { findSaleCustomer } from '@/features/fiscal/adapters/sale-customer.actions'
import { formatNoteTaxId, type SaleCustomer } from '@/features/fiscal/core/note-buyer'
import { NoteBuyerField } from '@/features/fiscal/ui/NoteBuyerField'
import type { PosCustomerOption } from '@/features/pos/adapters/load-pos'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { Button, Label } from '@cbrl/design'
import { UserRoundX } from 'lucide-react'
import { useCallback, useId, useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'

export type PosSaleCustomer = {
  readonly customer: SaleCustomer | null
  readonly linked: boolean
  readonly buyer: string
}

export const NO_SALE_CUSTOMER: PosSaleCustomer = { customer: null, linked: false, buyer: '' }

/** @remarks The customer of the checkout sale and the CPF on the note: picking a customer fills the note with their CPF/CNPJ; a CPF typed on a sale without customer links the customer found. */
export function PosCustomer({
  unitId,
  customers,
  noteEnabled,
  value,
  onChange,
  disabled,
}: {
  unitId: string
  customers: readonly PosCustomerOption[]
  noteEnabled: boolean
  value: PosSaleCustomer
  onChange: (update: (current: PosSaleCustomer) => PosSaleCustomer) => void
  disabled: boolean
}) {
  const ids = { customer: useId(), buyer: useId() }
  const [loading, startLoading] = useTransition()
  const [picked, setPicked] = useState<string>('')
  const options = useMemo<SearchComboboxOption[]>(
    () =>
      [...customers]
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
        .map((c) => ({
          value: c.id,
          label: c.name,
          detail: c.mobile ? formatBrazilPhone(c.mobile) : undefined,
          keywords: [c.mobile],
        })),
    [customers],
  )

  function pick(customerId: string) {
    const option = customers.find((c) => c.id === customerId)
    if (!option) return
    setPicked(customerId)
    onChange(() => ({
      customer: { ...option, taxId: null },
      linked: false,
      buyer: '',
    }))
    startLoading(async () => {
      const result = await findSaleCustomer({ unitId, customerId }).catch(() => null)
      if (!result?.ok) {
        if (result) toast.error(result.error)
        return
      }
      const found = result.customer
      if (!found) return
      onChange((current) =>
        current.customer?.id === found.id
          ? { customer: found, linked: false, buyer: formatNoteTaxId(found.taxId) }
          : current,
      )
    })
  }

  const onMatch = useCallback(
    (found: SaleCustomer) => {
      onChange((current) =>
        current.customer === null ? { ...current, customer: found, linked: true } : current,
      )
    },
    [onChange],
  )

  const customer = value.customer
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.customer}>Cliente (opcional)</Label>
        {customer && !value.linked ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-ui min-w-0 truncate">
              <span className="font-medium">{customer.name}</span>
              {customer.mobile ? (
                <span className="text-muted-foreground">
                  {' '}
                  · {formatBrazilPhone(customer.mobile)}
                </span>
              ) : null}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remover cliente"
              title="Remover cliente"
              disabled={disabled}
              onClick={() => {
                setPicked('')
                onChange(() => NO_SALE_CUSTOMER)
              }}
            >
              <UserRoundX aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <SearchCombobox
            id={ids.customer}
            name="customerId"
            options={options}
            value={picked}
            onValueChange={pick}
            placeholder="Vincular cliente…"
            searchPlaceholder="Nome ou celular"
            emptyLabel="Nenhum cliente encontrado."
          />
        )}
      </div>
      {noteEnabled ? (
        <NoteBuyerField
          id={ids.buyer}
          unitId={unitId}
          value={value.buyer}
          onChange={(buyer) => onChange((current) => ({ ...current, buyer }))}
          customer={customer}
          linked={value.linked}
          onMatch={onMatch}
          onUndoLink={() => onChange((current) => ({ ...current, customer: null, linked: false }))}
          onCustomerSaved={(taxId) =>
            onChange((current) =>
              current.customer ? { ...current, customer: { ...current.customer, taxId } } : current,
            )
          }
          label="CPF na nota?"
          disabled={disabled || loading}
        />
      ) : null}
    </div>
  )
}
