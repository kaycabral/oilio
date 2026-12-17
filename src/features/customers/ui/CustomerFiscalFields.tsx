'use client'

import { AddressFields } from '@/components/address-fields'
import { EMPTY_ADDRESS, type Address } from '@/domain'
import {
  formatCustomerTaxId,
  type CustomerProfile,
} from '@/features/customers/core/customer-profile'
import { useCompanyLookup } from '@/features/customers/ui/use-company-lookup'
import {
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { useEffect, useId, useState } from 'react'

const ICMS_OPTIONS = [
  { value: '9', label: 'Não contribuinte (consumidor final)' },
  { value: '1', label: 'Contribuinte, com Inscrição Estadual' },
  { value: '2', label: 'Contribuinte isento de Inscrição Estadual' },
] as const

export function CustomerFiscalFields({
  profile,
  addressRequired = false,
}: {
  profile: CustomerProfile
  addressRequired?: boolean
}) {
  const uid = useId()
  const [taxId, setTaxId] = useState(formatCustomerTaxId(profile.taxId) ?? '')
  const [legalName, setLegalName] = useState(profile.legalName ?? '')
  const [address, setAddress] = useState<Address | null>(profile.address)
  const [addressKey, setAddressKey] = useState(0)
  const [indicator, setIndicator] = useState(String(profile.ieIndicator))
  const digits = taxId.replace(/\D/g, '')
  const isCompany = digits.length === 14
  const lookup = useCompanyLookup(taxId, profile.taxId)

  useEffect(() => {
    if (!lookup.data) return
    setLegalName(lookup.data.legalName)
    if (lookup.data.address) {
      setAddress(lookup.data.address)
      setAddressKey((key) => key + 1)
    }
  }, [lookup.data])

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${uid}-tax-id`}>CPF ou CNPJ</FieldLabel>
          <Input
            id={`${uid}-tax-id`}
            name="taxId"
            autoComplete="off"
            inputMode="numeric"
            placeholder="Só os números"
            maxLength={18}
            value={taxId}
            onChange={(e) => setTaxId(e.target.value)}
          />
          {lookup.loading ? <FieldDescription>Consultando a Receita…</FieldDescription> : null}
          {lookup.error ? (
            <FieldDescription className="text-destructive">{lookup.error}</FieldDescription>
          ) : null}
          {lookup.data ? (
            <FieldDescription>Dados preenchidos pela Receita. Confira.</FieldDescription>
          ) : null}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-email`}>E-mail</FieldLabel>
          <Input
            id={`${uid}-email`}
            name="email"
            type="email"
            autoComplete="off"
            inputMode="email"
            placeholder="nome@email.com"
            defaultValue={profile.email ?? ''}
          />
        </Field>
      </div>

      {isCompany ? (
        <>
          <Field>
            <FieldLabel htmlFor={`${uid}-legal-name`} required>
              Razão social
            </FieldLabel>
            <Input
              id={`${uid}-legal-name`}
              name="legalName"
              autoComplete="off"
              maxLength={120}
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel
                htmlFor={`${uid}-icms`}
                info="Na dúvida, pergunte ao cliente se a empresa tem Inscrição Estadual."
              >
                ICMS
              </FieldLabel>
              <input type="hidden" name="ieIndicator" value={indicator} />
              <Select value={indicator} onValueChange={setIndicator}>
                <SelectTrigger id={`${uid}-icms`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ICMS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {indicator === '1' ? (
              <Field>
                <FieldLabel htmlFor={`${uid}-ie`} required>
                  Inscrição Estadual
                </FieldLabel>
                <Input
                  id={`${uid}-ie`}
                  name="stateRegistration"
                  autoComplete="off"
                  inputMode="numeric"
                  maxLength={20}
                  defaultValue={profile.stateRegistration ?? ''}
                />
              </Field>
            ) : null}
          </div>
        </>
      ) : (
        <input type="hidden" name="ieIndicator" value="9" />
      )}

      <AddressFields
        key={addressKey}
        defaults={address ?? EMPTY_ADDRESS}
        optional={!addressRequired}
        compact
      />
    </>
  )
}
