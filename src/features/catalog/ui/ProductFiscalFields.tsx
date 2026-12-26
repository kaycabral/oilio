'use client'

import type { CatalogProductItem } from '@/domain'
import { FIELD_SOURCE_LABEL } from '@/features/fiscal/core/derived-taxation'
import { Input, Label } from '@cbrl/design'
import { useId } from 'react'

export function ProductFiscalFields({ product }: { product: CatalogProductItem | null }) {
  const uid = useId()
  const fiscal = product?.fiscal
  const fields: { name: string; label: string; value: string; hint: string; max: number }[] = [
    {
      name: 'cest',
      label: 'CEST',
      value: product?.cest ?? '',
      hint: 'Em branco: preenchido pelo NCM quando a tabela do CONFAZ é clara',
      max: 9,
    },
    {
      name: 'fiscalOrigin',
      label: 'Origem',
      value: fiscal?.origin ?? '',
      hint: '0 nacional, 1 ou 2 importado',
      max: 1,
    },
    {
      name: 'fiscalTaxUnit',
      label: 'Unidade tributável',
      value: fiscal?.taxUnit?.unit ?? '',
      hint: 'Se diferente da venda, ex.: UN',
      max: 6,
    },
    {
      name: 'fiscalTaxFactor',
      label: 'Unidades tributáveis por unidade vendida',
      value: fiscal?.taxUnit?.factor.toString() ?? '',
      hint: 'Ex.: 12 numa caixa com 12',
      max: 8,
    },
  ]
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-ui font-medium">Identificação fiscal</legend>
      <p className="text-caption text-muted-foreground">
        {`NCM, CEST, origem e unidade tributável: ${FIELD_SOURCE_LABEL.store}. CFOP, CST/CSOSN, ICMS, PIS/COFINS e DIFAL: ${FIELD_SOURCE_LABEL.rule}, na emissão.`}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.name} className="flex flex-col gap-2">
            <Label htmlFor={`${uid}-${field.name}`}>{field.label}</Label>
            <Input
              autoComplete="off"
              id={`${uid}-${field.name}`}
              name={field.name}
              inputMode="decimal"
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
