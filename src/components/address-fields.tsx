'use client'

import type { Address } from '@/domain'
import { useCepLookup } from '@/hooks/use-cep-lookup'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  Input,
} from '@cbrl/design'
import { useEffect, useId, useState } from 'react'

function formatCep(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8)
  if (digits.length <= 5) return digits
  return `${digits.slice(0, 5)}-${digits.slice(5)}`
}

export function AddressFields({
  defaults,
  simplified = false,
  numberRequired = false,
  optional = false,
  compact = false,
}: {
  defaults?: Address | null
  simplified?: boolean
  numberRequired?: boolean
  optional?: boolean
  compact?: boolean
}) {
  const uid = useId()
  const [postalCode, setPostalCode] = useState(defaults?.postalCode ?? '')
  const lookup = useCepLookup(postalCode)
  const [state, setStateValue] = useState(defaults?.state ?? '')
  const [city, setCityValue] = useState(defaults?.city ?? '')
  const [cityIbgeCode, setCityIbgeCode] = useState(defaults?.cityIbgeCode ?? '')
  const [neighborhood, setNeighborhood] = useState(defaults?.neighborhood ?? '')
  const [street, setStreet] = useState(defaults?.street ?? '')

  function setState(value: string): void {
    setStateValue(value)
    setCityIbgeCode('')
  }

  function setCity(value: string): void {
    setCityValue(value)
    setCityIbgeCode('')
  }

  useEffect(() => {
    if (lookup.data) {
      setStateValue(lookup.data.state)
      setCityValue(lookup.data.city)
      setCityIbgeCode('')
      setNeighborhood(lookup.data.neighborhood)
      if (lookup.data.street) setStreet(lookup.data.street)
    }
  }, [lookup.data])

  const hasLookupData = Boolean(state || city || neighborhood || street)
  const revealsOnLookup = simplified || compact
  const showRest = revealsOnLookup ? hasLookupData || (compact && Boolean(lookup.error)) : true

  return (
    <FieldSet>
      <FieldLegend>Endereço</FieldLegend>
      <input type="hidden" name="cityIbgeCode" value={cityIbgeCode} />
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${uid}-addr-cep`} required={!optional}>
            CEP
          </FieldLabel>
          <Input
            id={`${uid}-addr-cep`}
            name="postalCode"
            autoComplete="off"
            value={formatCep(postalCode)}
            onChange={(e) => setPostalCode(e.target.value)}
            inputMode="numeric"
            placeholder="00000-000"
            required={!optional}
            maxLength={9}
          />
          {(() => {
            if (lookup.loading) return <FieldDescription>Consultando…</FieldDescription>
            if (lookup.error)
              return (
                <FieldDescription className="text-destructive">{lookup.error}</FieldDescription>
              )
            return null
          })()}
        </Field>

        {simplified && !showRest ? <PendingLookupConstraint /> : null}
        {(() => {
          if (!showRest) return null
          if (simplified) {
            return (
              <SimplifiedBody
                state={state}
                city={city}
                neighborhood={neighborhood}
                street={street}
                defaults={defaults ?? null}
                numberRequired={numberRequired}
              />
            )
          }
          return (
            <FullBody
              state={state}
              setState={setState}
              city={city}
              setCity={setCity}
              neighborhood={neighborhood}
              setNeighborhood={setNeighborhood}
              street={street}
              setStreet={setStreet}
              defaults={defaults ?? null}
              numberRequired={numberRequired}
              fieldsRequired={!optional}
              compact={compact}
            />
          )
        })()}
      </FieldGroup>
    </FieldSet>
  )
}

function PendingLookupConstraint() {
  return (
    <Input
      autoComplete="off"
      type="text"
      className="hidden"
      name="addressResolved"
      defaultValue=""
      required
      tabIndex={-1}
      aria-hidden
      aria-label="CEP"
    />
  )
}

function SimplifiedBody({
  state,
  city,
  neighborhood,
  street,
  defaults,
  numberRequired,
}: {
  state: string
  city: string
  neighborhood: string
  street: string
  defaults: Address | null
  numberRequired: boolean
}) {
  const uid = useId()
  return (
    <>
      <input type="hidden" name="state" value={state} required />
      <input type="hidden" name="city" value={city} required />
      <input type="hidden" name="neighborhood" value={neighborhood} required />
      <input type="hidden" name="street" value={street} required />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field>
          <FieldLabel htmlFor={`${uid}-addr-number-s`} required={numberRequired}>
            Número
          </FieldLabel>
          <Input
            id={`${uid}-addr-number-s`}
            name="number"
            autoComplete="off"
            defaultValue={defaults?.number ?? ''}
            placeholder={numberRequired ? 'Ex.: 123' : 'Opcional'}
            required={numberRequired}
          />
        </Field>
        <Field className="md:col-span-2">
          <FieldLabel htmlFor={`${uid}-addr-complement-s`}>Complemento</FieldLabel>
          <Input
            id={`${uid}-addr-complement-s`}
            name="complement"
            autoComplete="off"
            defaultValue={defaults?.complement ?? ''}
            placeholder="Opcional (sala, andar, etc.)"
          />
        </Field>
      </div>

      <FieldDescription className="truncate">
        {[street, neighborhood, city && state ? `${city}/${state}` : city || state]
          .filter(Boolean)
          .join(' · ')}
      </FieldDescription>
    </>
  )
}

function FullBody({
  state,
  setState,
  city,
  setCity,
  neighborhood,
  setNeighborhood,
  street,
  setStreet,
  defaults,
  numberRequired,
  fieldsRequired,
  compact,
}: {
  state: string
  setState: (v: string) => void
  city: string
  setCity: (v: string) => void
  neighborhood: string
  setNeighborhood: (v: string) => void
  street: string
  setStreet: (v: string) => void
  defaults: Address | null
  numberRequired: boolean
  fieldsRequired: boolean
  compact: boolean
}) {
  const uid = useId()
  if (compact) {
    return (
      <CompactBody
        uid={uid}
        state={state}
        setState={setState}
        city={city}
        setCity={setCity}
        neighborhood={neighborhood}
        setNeighborhood={setNeighborhood}
        street={street}
        setStreet={setStreet}
        defaults={defaults}
      />
    )
  }
  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Field>
          <FieldLabel htmlFor={`${uid}-addr-state`} required={fieldsRequired}>
            Estado
          </FieldLabel>
          <Input
            id={`${uid}-addr-state`}
            name="state"
            autoComplete="off"
            value={state}
            onChange={(e) => setState(e.target.value)}
            required={fieldsRequired}
          />
        </Field>
        <Field className="md:col-span-3">
          <FieldLabel htmlFor={`${uid}-addr-city`} required={fieldsRequired}>
            Cidade
          </FieldLabel>
          <Input
            id={`${uid}-addr-city`}
            name="city"
            autoComplete="off"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            required={fieldsRequired}
          />
        </Field>
      </div>

      <Field>
        <FieldLabel htmlFor={`${uid}-addr-neighborhood`} required={fieldsRequired}>
          Bairro
        </FieldLabel>
        <Input
          id={`${uid}-addr-neighborhood`}
          name="neighborhood"
          autoComplete="off"
          value={neighborhood}
          onChange={(e) => setNeighborhood(e.target.value)}
          required={fieldsRequired}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={`${uid}-addr-street`} required={fieldsRequired}>
          Logradouro
        </FieldLabel>
        <Input
          id={`${uid}-addr-street`}
          name="street"
          autoComplete="off"
          value={street}
          onChange={(e) => setStreet(e.target.value)}
          required={fieldsRequired}
        />
      </Field>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field>
          <FieldLabel htmlFor={`${uid}-addr-number`} required={numberRequired}>
            Número
          </FieldLabel>
          <Input
            id={`${uid}-addr-number`}
            name="number"
            autoComplete="off"
            defaultValue={defaults?.number ?? ''}
            placeholder={numberRequired ? 'Ex.: 123' : 'Opcional'}
            required={numberRequired}
          />
        </Field>
        <Field className="md:col-span-2">
          <FieldLabel htmlFor={`${uid}-addr-complement`}>Complemento</FieldLabel>
          <Input
            id={`${uid}-addr-complement`}
            name="complement"
            autoComplete="off"
            defaultValue={defaults?.complement ?? ''}
            placeholder="Opcional (sala, andar, etc.)"
          />
        </Field>
      </div>
    </>
  )
}

function CompactBody({
  uid,
  state,
  setState,
  city,
  setCity,
  neighborhood,
  setNeighborhood,
  street,
  setStreet,
  defaults,
}: {
  uid: string
  state: string
  setState: (v: string) => void
  city: string
  setCity: (v: string) => void
  neighborhood: string
  setNeighborhood: (v: string) => void
  street: string
  setStreet: (v: string) => void
  defaults: Address | null
}) {
  return (
    <>
      <div className="grid grid-cols-4 gap-4">
        <Field className="col-span-3">
          <FieldLabel htmlFor={`${uid}-addr-street`}>Logradouro</FieldLabel>
          <Input
            id={`${uid}-addr-street`}
            name="street"
            autoComplete="off"
            value={street}
            onChange={(e) => setStreet(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-addr-number`}>Número</FieldLabel>
          <Input
            id={`${uid}-addr-number`}
            name="number"
            autoComplete="off"
            defaultValue={defaults?.number ?? ''}
          />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${uid}-addr-neighborhood`}>Bairro</FieldLabel>
          <Input
            id={`${uid}-addr-neighborhood`}
            name="neighborhood"
            autoComplete="off"
            value={neighborhood}
            onChange={(e) => setNeighborhood(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-addr-complement`}>Complemento</FieldLabel>
          <Input
            id={`${uid}-addr-complement`}
            name="complement"
            autoComplete="off"
            defaultValue={defaults?.complement ?? ''}
            placeholder="Opcional"
          />
        </Field>
      </div>
      <div className="grid grid-cols-4 gap-4">
        <Field className="col-span-3">
          <FieldLabel htmlFor={`${uid}-addr-city`}>Cidade</FieldLabel>
          <Input
            id={`${uid}-addr-city`}
            name="city"
            autoComplete="off"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-addr-state`}>UF</FieldLabel>
          <Input
            id={`${uid}-addr-state`}
            name="state"
            autoComplete="off"
            value={state}
            maxLength={2}
            onChange={(e) => setState(e.target.value)}
          />
        </Field>
      </div>
    </>
  )
}
