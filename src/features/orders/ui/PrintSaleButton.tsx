'use client'

import { draftHasSaleItem, type OrderDraft } from '@/features/orders/core/order-draft'
import { printDisabledReason } from '@/features/orders/core/quote'
import { Button } from '@cbrl/design'
import { Printer } from 'lucide-react'

function PrintSaleButton({
  label,
  onPrint,
  disabledReason,
  saving,
}: {
  label: string
  onPrint: () => void
  disabledReason: string | null
  saving: boolean
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      onClick={onPrint}
      disabled={disabledReason !== null || saving}
      title={disabledReason ?? undefined}
    >
      <Printer aria-hidden="true" />
      {label}
    </Button>
  )
}

/** @remarks The quote while the sale is open, its receipt once closed. */
export function SalePrintAction({
  draft,
  draftValid,
  editable,
  saving,
  onPrint,
}: {
  draft: OrderDraft
  draftValid: boolean
  editable: boolean
  saving: boolean
  onPrint: () => void
}) {
  return (
    <PrintSaleButton
      label={editable ? 'Imprimir orçamento' : 'Imprimir recibo'}
      onPrint={onPrint}
      disabledReason={editable ? printDisabledReason(draftValid, draftHasSaleItem(draft)) : null}
      saving={saving}
    />
  )
}
