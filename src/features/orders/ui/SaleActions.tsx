'use client'

import { draftHasSaleItem, type OrderDraft } from '@/features/orders/core/order-draft'
import { quoteDisabledReason } from '@/features/orders/core/quote'
import { Button, WhatsappIcon } from '@cbrl/design'
import { Printer } from 'lucide-react'

/** @remarks The quote, sent or printed, while the sale is open; its receipt once closed. */
export function SaleActions({
  draft,
  draftValid,
  editable,
  saving,
  onPrint,
  onSendQuote,
}: {
  draft: OrderDraft
  draftValid: boolean
  editable: boolean
  saving: boolean
  onPrint: () => void
  onSendQuote: () => void
}) {
  const reason = editable ? quoteDisabledReason(draftValid, draftHasSaleItem(draft)) : null
  const shared = {
    type: 'button',
    variant: 'outline',
    size: 'xs',
    disabled: reason !== null || saving,
    title: reason ?? undefined,
  } as const
  return (
    <>
      {editable ? (
        <Button {...shared} onClick={onSendQuote}>
          <WhatsappIcon aria-hidden="true" />
          Enviar no WhatsApp
        </Button>
      ) : null}
      <Button {...shared} onClick={onPrint}>
        <Printer aria-hidden="true" />
        {editable ? 'Imprimir orçamento' : 'Imprimir recibo'}
      </Button>
    </>
  )
}
