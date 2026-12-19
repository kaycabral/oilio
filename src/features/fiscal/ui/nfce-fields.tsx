'use client'

import { type ChecklistItem, type TaxDefaults } from '@/features/fiscal/core/fiscal-setup'
import {
  Field as DsField,
  FieldDescription,
  FieldLabel,
  Input,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'
import { Check, Circle } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'

export function DerivedNfceFields({
  tax,
  cityIbgeCode,
  required,
}: {
  tax: TaxDefaults
  cityIbgeCode: string
  required: boolean
}) {
  return (
    <>
      <input type="hidden" name="defaultCfop" value={tax.defaultCfop} />
      <input type="hidden" name="defaultCsosn" value={tax.defaultCsosn} />
      <input type="hidden" name="defaultPisCofinsCst" value={tax.defaultPisCofinsCst} />
      <input type="hidden" name="defaultIcmsCst" value={tax.defaultIcmsCst} />
      <input type="hidden" name="defaultIcmsRate" value={tax.defaultIcmsRate} />
      <input type="hidden" name="defaultPisRate" value={tax.defaultPisRate} />
      <input type="hidden" name="defaultCofinsRate" value={tax.defaultCofinsRate} />
      <input type="hidden" name="defaultIbsCbsCst" value={tax.defaultIbsCbsCst} />
      <input
        type="hidden"
        name="defaultIbsCbsClassification"
        value={tax.defaultIbsCbsClassification}
      />
      {tax.simplesIbsCbs ? <input type="hidden" name="simplesIbsCbs" value="on" /> : null}
      {cityIbgeCode ? (
        <input type="hidden" name="cityIbgeCode" value={cityIbgeCode} />
      ) : (
        <Field
          label="Código IBGE do município"
          htmlFor="nfce-city"
          hint="Não achamos o município pelo endereço da unidade. São 7 dígitos; a contabilidade sabe."
        >
          <Input
            autoComplete="off"
            id="nfce-city"
            name="cityIbgeCode"
            inputMode="numeric"
            maxLength={7}
            required={required}
          />
        </Field>
      )}
    </>
  )
}

export function Field({
  label,
  htmlFor,
  hint,
  note,
  children,
}: {
  label: string
  htmlFor: string
  hint?: React.ReactNode
  note?: string
  children: React.ReactNode
}) {
  return (
    <DsField className="gap-1.5">
      <FieldLabel htmlFor={htmlFor} info={hint}>
        {label}
      </FieldLabel>
      {children}
      {note ? <FieldDescription>{note}</FieldDescription> : null}
    </DsField>
  )
}

const CHECKLIST_LINKS: Record<NonNullable<ChecklistItem['link']>, Route> = {
  productsWithoutNcm: '/catalog?kind=product&status=no-ncm',
}

export function ReadyChecklist({ items }: { items: ChecklistItem[] }) {
  const pending = items.filter((item) => !item.done)
  const done = items.filter((item) => item.done)
  return (
    <SettingsGroup
      title={pending.length === 0 ? 'Pronto para emitir' : 'Para emitir, falta'}
      listLabel="Passos para emitir"
    >
      {pending.map((item) => (
        <SettingsItem
          as="li"
          key={item.key}
          leading={<Circle className="text-muted-foreground size-4" aria-label="Falta" />}
          label={item.label}
          description={
            item.link ? (
              <>
                {item.hint}{' '}
                <Link href={CHECKLIST_LINKS[item.link]} className="underline underline-offset-2">
                  Ver produtos
                </Link>
              </>
            ) : (
              item.hint
            )
          }
        />
      ))}
      {done.map((item) => (
        <SettingsItem
          as="li"
          key={item.key}
          leading={<Check className="text-success size-4" aria-label="Feito" />}
          label={item.label}
        />
      ))}
    </SettingsGroup>
  )
}
