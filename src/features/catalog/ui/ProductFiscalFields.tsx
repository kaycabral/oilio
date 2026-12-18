'use client'

import type { CatalogProductItem } from '@/domain'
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
      name: 'fiscalCfop',
      label: 'CFOP',
      value: fiscal?.cfop ?? '',
      hint: 'Ex.: 5102, 5405',
      max: 5,
    },
    {
      name: 'fiscalIcmsCode',
      label: 'CST ou CSOSN do ICMS',
      value: fiscal?.icms?.code ?? '',
      hint: 'Ex.: 102, 500, 00, 60',
      max: 3,
    },
    {
      name: 'fiscalIcmsRate',
      label: 'Alíquota do ICMS (%)',
      value: fiscal?.icms?.rate?.toString() ?? '',
      hint: 'Regime normal',
      max: 8,
    },
    {
      name: 'fiscalPisCofinsCst',
      label: 'CST de PIS/COFINS',
      value: fiscal?.pisCofins?.cst ?? '',
      hint: 'Ex.: 49, 01, 04',
      max: 2,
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
    {
      name: 'fiscalDifalRate',
      label: 'Alíquota interna do destino (%)',
      value: fiscal?.difal?.internalRate?.toString() ?? '',
      hint: 'DIFAL, se diferente do padrão do estado',
      max: 8,
    },
    {
      name: 'fiscalDifalFcp',
      label: 'Fundo de pobreza do destino (%)',
      value: fiscal?.difal?.fcpRate?.toString() ?? '',
      hint: 'DIFAL, se diferente do padrão do estado',
      max: 8,
    },
  ]
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-ui font-medium">Tributação</legend>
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
