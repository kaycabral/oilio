'use client'

import { PhoneInput } from '@/components/PhoneInput'
import { SearchCombobox, type SearchComboboxOption } from '@/components/search-combobox'
import { Input, Label } from '@cbrl/design'
import { useState } from 'react'

type CustomerMode = 'existing' | 'new'

export function draftFromQuery(query: string): { name: string; mobile: string } {
  const digits = query.replace(/\D/g, '')
  const looksLikePhone = digits.length >= 8 && /^[\d\s()+-]+$/.test(query)
  return looksLikePhone ? { name: '', mobile: digits } : { name: query, mobile: '' }
}

export function CustomerField({
  options,
  value,
  onValueChange,
  allowCreate,
}: {
  options: SearchComboboxOption[]
  value: string
  onValueChange: (value: string) => void
  allowCreate: boolean
}) {
  const [mode, setMode] = useState<CustomerMode>('existing')
  const [draft, setDraft] = useState({ name: '', mobile: '' })

  return (
    <div className="flex flex-col gap-1">
      <input type="hidden" name="customerMode" value={mode} />
      <div className="flex items-center justify-between">
        <Label htmlFor="appointment-customer" className="text-ui font-medium">
          Cliente
        </Label>
        {mode === 'new' ? (
          <button
            type="button"
            onClick={() => setMode('existing')}
            className="text-interactive text-xs hover:underline"
          >
            ← Buscar cliente
          </button>
        ) : null}
      </div>
      {mode === 'existing' ? (
        <SearchCombobox
          id="appointment-customer"
          name="customerId"
          required
          options={options}
          value={value}
          onValueChange={onValueChange}
          placeholder="Buscar por nome ou celular…"
          searchPlaceholder="Nome ou celular"
          emptyLabel="Nenhum cliente encontrado."
          create={
            allowCreate
              ? {
                  label: (q) => (q ? `Cadastrar "${q}"` : 'Cadastrar novo cliente'),
                  onCreate: (q) => {
                    setDraft(draftFromQuery(q))
                    setMode('new')
                  },
                }
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Input
            name="newCustomerName"
            autoComplete="off"
            placeholder="Nome"
            aria-label="Nome do cliente"
            required
            minLength={2}
            defaultValue={draft.name}
          />
          <PhoneInput
            name="newCustomerMobile"
            autoComplete="off"
            aria-label="Celular do cliente"
            required
            defaultValue={draft.mobile}
          />
        </div>
      )}
    </div>
  )
}
