'use client'

import type { CatalogServiceItem } from '@/domain'
import { Input, Label } from '@cbrl/design'
import { useId } from 'react'

export function ServiceFiscalFields({ service }: { service: CatalogServiceItem | null }) {
  const uid = useId()
  const fiscal = service?.fiscal
  const fields: { name: string; label: string; value: string; hint: string; max: number }[] = [
    {
      name: 'fiscalNationalCode',
      label: 'Código de tributação nacional',
      value: fiscal?.service?.nationalCode ?? '',
      hint: 'cTribNac, 6 dígitos. Ex.: 060101',
      max: 8,
    },
    {
      name: 'fiscalNbs',
      label: 'Código NBS',
      value: fiscal?.service?.nbs ?? '',
      hint: '9 dígitos',
      max: 12,
    },
    {
      name: 'fiscalMunicipalCode',
      label: 'Código do serviço no município',
      value: fiscal?.service?.municipalCode ?? '',
      hint: 'Se a prefeitura exigir',
      max: 20,
    },
    {
      name: 'fiscalIbsCbsCst',
      label: 'CST do IBS/CBS',
      value: fiscal?.ibsCbs?.cst ?? '',
      hint: 'Ex.: 000',
      max: 3,
    },
    {
      name: 'fiscalClassification',
      label: 'Classificação tributária',
      value: fiscal?.ibsCbs?.classification ?? '',
      hint: 'cClassTrib, 6 dígitos',
      max: 6,
    },
  ]
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-ui font-medium">Nota fiscal de serviço</legend>
      <p className="text-caption text-muted-foreground">
        Deixe em branco para usar o padrão da unidade.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.name} className="flex flex-col gap-2">
            <Label htmlFor={`${uid}-${field.name}`}>{field.label}</Label>
            <Input
              autoComplete="off"
              id={`${uid}-${field.name}`}
              name={field.name}
              maxLength={field.max}
              defaultValue={field.value}
              placeholder={field.hint}
            />
          </div>
        ))}
      </div>
    </fieldset>
  )
}
