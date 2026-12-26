'use client'

import { type ChecklistItem } from '@/features/fiscal/core/fiscal-setup'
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
  simplesIbsCbs,
  cityIbgeCode,
  required,
}: {
  simplesIbsCbs: boolean
  cityIbgeCode: string
  required: boolean
}) {
  return (
    <>
      {simplesIbsCbs ? <input type="hidden" name="simplesIbsCbs" value="on" /> : null}
      {cityIbgeCode ? (
        <input type="hidden" name="cityIbgeCode" value={cityIbgeCode} />
      ) : (
        <Field
          label="Código IBGE do município"
          htmlFor="nfce-city"
          hint="Os 7 dígitos do município da unidade. Peça à contabilidade se não souber."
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
