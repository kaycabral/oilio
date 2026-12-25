'use client'

import type { CatalogProductItem } from '@/domain'
import {
  suggestProductIcms,
  type IcmsSuggestion,
} from '@/features/catalog/adapters/tax-review.actions'
import type { ProductFiscalMode } from '@/features/catalog/core/product-fiscal'
import { formatCest } from '@/features/catalog/core/tax-review'
import { FIELD_SOURCE_LABEL } from '@/features/fiscal/core/derived-taxation'
import { Button, Input, Label } from '@cbrl/design'
import { useEffect, useId, useRef, useState, useTransition, type RefObject } from 'react'

function fieldValue(form: HTMLFormElement, name: string): string {
  const field = form.elements.namedItem(name)
  return field instanceof HTMLInputElement ? field.value : ''
}

function setFieldValue(form: HTMLFormElement, name: string, value: string): void {
  const field = form.elements.namedItem(name)
  if (field instanceof HTMLInputElement) field.value = value
}

function IcmsSuggestionNote({
  suggestion,
  onApply,
}: {
  suggestion: IcmsSuggestion | null
  onApply: () => void
}) {
  if (suggestion === null) return null
  if (suggestion.status === 'unavailable') {
    return suggestion.reason ? (
      <p className="text-caption text-muted-foreground">{suggestion.reason}</p>
    ) : null
  }
  const { classification } = suggestion
  if (classification.status === 'review') {
    return (
      <p className="text-caption text-muted-foreground" role="status">
        Revisar: {classification.reason}
      </p>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2" role="status">
      <span className="text-caption">
        {`Sugestão: CFOP ${classification.cfop} · CSOSN ${classification.csosn} · CEST ${formatCest(classification.cest)}`}
      </span>
      <Button type="button" variant="outline" size="sm" onClick={onApply}>
        Aplicar
      </Button>
    </div>
  )
}

function useIcmsSuggestion(fieldset: RefObject<HTMLFieldSetElement | null>) {
  const [suggestion, setSuggestion] = useState<IcmsSuggestion | null>(null)
  const [, startTransition] = useTransition()
  useEffect(() => {
    const form = fieldset.current?.form
    const ncm = form?.elements.namedItem('ncm')
    if (!form || !(ncm instanceof HTMLInputElement)) return
    const suggest = () => {
      if (ncm.value.replace(/\D/g, '').length !== 8) return setSuggestion(null)
      startTransition(async () => {
        setSuggestion(
          await suggestProductIcms({
            ncm: ncm.value,
            cest: fieldValue(form, 'cest'),
            name: fieldValue(form, 'name'),
          }),
        )
      })
    }
    ncm.addEventListener('change', suggest)
    return () => ncm.removeEventListener('change', suggest)
  }, [fieldset])
  const apply = () => {
    const form = fieldset.current?.form
    if (!form || suggestion?.status !== 'ready') return
    const { cfop, csosn, cest } = suggestion.classification
    setFieldValue(form, 'fiscalCfop', cfop ?? '')
    setFieldValue(form, 'fiscalIcmsCode', csosn ?? '')
    setFieldValue(form, 'cest', cest ?? '')
    setSuggestion(null)
  }
  return { suggestion, apply }
}

const IDENTIFICATION_FIELDS = new Set(['cest', 'fiscalOrigin', 'fiscalTaxUnit', 'fiscalTaxFactor'])

export function ProductFiscalFields({
  product,
  mode = 'full',
}: {
  product: CatalogProductItem | null
  mode?: Exclude<ProductFiscalMode, 'hidden'>
}) {
  const uid = useId()
  const fieldset = useRef<HTMLFieldSetElement>(null)
  const { suggestion, apply } = useIcmsSuggestion(fieldset)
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
  const identification = mode === 'identification'
  const shown = identification
    ? fields.filter((field) => IDENTIFICATION_FIELDS.has(field.name))
    : fields
  return (
    <fieldset ref={fieldset} className="flex flex-col gap-3">
      <legend className="text-ui font-medium">
        {identification ? 'Identificação fiscal' : 'Tributação'}
      </legend>
      {identification ? (
        <p className="text-caption text-muted-foreground">
          {`NCM, CEST, origem e unidade tributável: ${FIELD_SOURCE_LABEL.store}. CFOP, CST/CSOSN, ICMS, PIS/COFINS e DIFAL: ${FIELD_SOURCE_LABEL.rule}, na emissão.`}
        </p>
      ) : (
        <>
          <p className="text-caption text-muted-foreground">
            Deixe em branco para usar o padrão da unidade.
          </p>
          <IcmsSuggestionNote suggestion={suggestion} onApply={apply} />
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {shown.map((field) => (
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
