'use client'

import { displayCode } from '@/features/catalog/core/scan'
import { Input, Label } from '@cbrl/design'
import { useId } from 'react'

export function ProductBarcodeField({ gtin14 }: { gtin14: string }) {
  const uid = useId()
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${uid}-catalog-barcode`}>Código de barras</Label>
      <Input
        autoComplete="off"
        id={`${uid}-catalog-barcode`}
        value={displayCode(gtin14)}
        readOnly
        inputMode="numeric"
        aria-describedby={`${uid}-catalog-barcode-hint`}
      />
      <span id={`${uid}-catalog-barcode-hint`} className="text-muted-foreground text-xs">
        Identifica o produto e não muda depois do cadastro.
      </span>
    </div>
  )
}
