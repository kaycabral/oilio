'use client'

import { PhoneInput } from '@/components/PhoneInput'
import { SearchCombobox, type SearchComboboxOption } from '@/components/search-combobox'
import { type Customer } from '@/domain'
import { draftFromQuery } from '@/features/agenda/ui/CustomerField'
import type { DraftCustomer } from '@/features/orders/core/order-draft'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { Button, Field, FieldLabel, Input } from '@cbrl/design'
import { UserRoundX } from 'lucide-react'
import { useMemo } from 'react'

function NewCustomerFields({
  value,
  onChange,
  onCancel,
}: {
  value: Extract<DraftCustomer, { mode: 'new' }>
  onChange: (value: DraftCustomer) => void
  onCancel: () => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="order-new-customer-name" required>
            Nome
          </FieldLabel>
          <Input
            autoComplete="off"
            id="order-new-customer-name"
            placeholder="Nome do cliente"
            minLength={2}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="order-new-customer-mobile" required>
            WhatsApp
          </FieldLabel>
          <PhoneInput
            id="order-new-customer-mobile"
            name="newCustomerMobile"
            autoComplete="off"
            defaultValue={value.mobile}
            onValueChange={(mobile) => onChange({ ...value, mobile })}
          />
        </Field>
      </div>
      <p className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
        O cliente é cadastrado ao salvar a venda.
        <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={onCancel}>
          Buscar cliente existente
        </Button>
      </p>
    </div>
  )
}

export function OrderCustomerSelector({
  value,
  customerRemoved,
  customers,
  canRegisterCustomer,
  editable,
  onChange,
}: {
  value: DraftCustomer
  customerRemoved: boolean
  customers: Customer[]
  canRegisterCustomer: boolean
  editable: boolean
  onChange: (value: DraftCustomer) => void
}) {
  const options = useMemo<SearchComboboxOption[]>(
    () =>
      [...customers]
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
        .map((c) => ({
          value: c.id,
          label: c.name,
          detail: formatBrazilPhone(c.mobile),
          keywords: [c.mobile],
        })),
    [customers],
  )

  if (!editable) {
    if (value.mode !== 'existing') {
      return (
        <p className="text-muted-foreground text-ui">
          {customerRemoved ? 'Cliente removido' : 'Venda avulsa, sem cliente vinculado.'}
        </p>
      )
    }
    return (
      <p className="text-ui">
        <span className="font-medium">{value.name}</span>
        <span className="text-muted-foreground"> · {formatBrazilPhone(value.mobile)}</span>
      </p>
    )
  }

  if (value.mode === 'new') {
    return (
      <NewCustomerFields
        value={value}
        onChange={onChange}
        onCancel={() => onChange({ mode: 'none' })}
      />
    )
  }

  return (
    <div className="flex items-end gap-2">
      <Field className="min-w-0 flex-1">
        <FieldLabel htmlFor="order-customer" className="sr-only">
          Cliente
        </FieldLabel>
        <SearchCombobox
          id="order-customer"
          name="customerId"
          options={options}
          value={value.mode === 'existing' ? value.customerId : ''}
          onValueChange={(customerId) => {
            const picked = customers.find((c) => c.id === customerId)
            if (picked) {
              onChange({ mode: 'existing', customerId, name: picked.name, mobile: picked.mobile })
            }
          }}
          placeholder={customerRemoved ? 'Cliente removido — vincular outro…' : 'Vincular cliente…'}
          searchPlaceholder="Nome ou celular"
          emptyLabel="Nenhum cliente encontrado."
          create={
            canRegisterCustomer
              ? {
                  label: (q) => (q ? `Cadastrar "${q}"` : 'Cadastrar novo cliente'),
                  onCreate: (q) => onChange({ mode: 'new', ...draftFromQuery(q) }),
                }
              : undefined
          }
        />
      </Field>
      {value.mode === 'existing' ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Remover cliente"
          title="Remover cliente"
          onClick={() => onChange({ mode: 'none' })}
        >
          <UserRoundX aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  )
}
