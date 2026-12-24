'use client'

import { issuePosSaleNfce } from '@/features/pos/adapters/pos.actions'
import { useCallback, useRef, useState } from 'react'
import type { SaleInvoiceState } from './SaleDone'

const UNREACHABLE: SaleInvoiceState = {
  kind: 'failed',
  invoice: null,
  message: 'A nota não saiu agora. Tente de novo em Últimas vendas.',
}

/** @remarks The note of the sale on screen. An answer that arrives after the operator moved on is dropped; the note itself is never lost, it shows in the latest sales. */
export function useSaleInvoice(autoIssue: boolean) {
  const [invoice, setInvoice] = useState<SaleInvoiceState>({ kind: 'none' })
  const current = useRef<string | null>(null)

  const issue = useCallback((orderId: string, buyerTaxId?: string) => {
    current.current = orderId
    setInvoice({ kind: 'issuing' })
    void issuePosSaleNfce(orderId, buyerTaxId)
      .catch(() => null)
      .then((outcome) => {
        if (current.current === orderId) setInvoice(outcome ?? UNREACHABLE)
      })
  }, [])

  const reset = useCallback(() => {
    current.current = null
    setInvoice({ kind: 'none' })
  }, [])

  const onRecorded = useCallback(
    (orderId: string, buyerTaxId?: string) => {
      if (autoIssue) void issuePosSaleNfce(orderId, buyerTaxId).catch(() => null)
    },
    [autoIssue],
  )

  return { invoice, issue, reset, onRecorded }
}
