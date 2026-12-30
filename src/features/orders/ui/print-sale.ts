'use client'

import { openPrintTab, printDocument } from '@/shared/lib/print-document'
import { toast } from 'sonner'

/** @remarks Prints the quote of an open sale or the receipt of a closed one. Pass the tab opened in the click when something is awaited before. */
export async function printSale(orderId: string, tab = openPrintTab()): Promise<void> {
  const printed = await printDocument(`/api/orders/${encodeURIComponent(orderId)}/print`, {
    title: 'Venda',
    tab,
  })
  if (!printed) toast.error('Não foi possível abrir a impressão. Tente de novo.')
}
