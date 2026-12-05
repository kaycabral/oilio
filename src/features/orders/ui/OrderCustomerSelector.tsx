'use client'

import { PhoneInput } from '@/components/PhoneInput'
import { SearchCombobox, type SearchComboboxOption } from '@/components/search-combobox'
import { type Customer } from '@/domain'
import { draftFromQuery } from '@/features/agenda/ui/CustomerField'
import { assignCustomerToOrder } from '@/features/orders/adapters/orders.actions'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { Button, Field, FieldLabel, Input } from '@cbrl/design'
import { UserRoundX } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'

export function OrderCustomerSelector({
  orderId,
  customer,
  customerRemoved,
  customers,
  canRegisterCustomer,
  editable,
}: {
  orderId: string
  customer: Customer | null
  customerRemoved: boolean
  customers: Customer[]
  canRegisterCustomer: boolean
  editable: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [draft, setDraft] = useState<{ name: string; mobile: string } | null>(null)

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

  function submit(formData: FormData, onSuccess?: () => void) {
    startTransition(async () => {
      const res = await assignCustomerToOrder(orderId, formData)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      onSuccess?.()
      router.refresh()
    })
  }

  function assign(fields: Record<string, string>, onSuccess?: () => void) {
    const formData = new FormData()
    for (const [key, value] of Object.entries(fields)) formData.set(key, value)
    submit(formData, onSuccess)
  }

  if (!editable) {
    if (!customer) {
      return (
        <p className="text-muted-foreground text-ui">
          {customerRemoved ? 'Cliente removido' : 'Venda avulsa, sem cliente vinculado.'}
        </p>
      )
    }
    return (
      <p className="text-ui">
        <span className="font-medium">{customer.name}</span>
        <span className="text-muted-foreground"> · {formatBrazilPhone(customer.mobile)}</span>
      </p>
    )
  }

  if (draft) {
    return (
      <form
        action={(formData) => submit(formData, () => setDraft(null))}
        className="flex flex-col gap-3"
      >
        <input type="hidden" name="customerMode" value="new" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="order-new-customer-name" required>
              Nome
            </FieldLabel>
            <Input
              id="order-new-customer-name"
              name="newCustomerName"
              placeholder="Nome do cliente"
              required
              minLength={2}
              defaultValue={draft.name}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="order-new-customer-mobile" required>
              WhatsApp
            </FieldLabel>
            <PhoneInput
              id="order-new-customer-mobile"
              name="newCustomerMobile"
              required
              defaultValue={draft.mobile}
            />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDraft(null)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button type="submit" size="sm" pending={pending} pendingLabel="Cadastrando…">
            Cadastrar e vincular
          </Button>
        </div>
      </form>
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
          value={customer?.id ?? ''}
          onValueChange={(customerId) => {
            if (customerId !== customer?.id) assign({ customerMode: 'existing', customerId })
          }}
          placeholder={customerRemoved ? 'Cliente removido — vincular outro…' : 'Vincular cliente…'}
          searchPlaceholder="Nome ou celular"
          emptyLabel="Nenhum cliente encontrado."
          create={
            canRegisterCustomer
              ? {
                  label: (q) => (q ? `Cadastrar "${q}"` : 'Cadastrar novo cliente'),
                  onCreate: (q) => setDraft(draftFromQuery(q)),
                }
              : undefined
          }
        />
      </Field>
      {customer || customerRemoved ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Remover cliente"
          title="Remover cliente"
          disabled={pending}
          onClick={() => assign({ customerMode: 'none' })}
        >
          <UserRoundX aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  )
}
