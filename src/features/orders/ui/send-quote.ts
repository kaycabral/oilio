'use client'

import { shareOrderQuote } from '@/features/orders/adapters/share-quote.actions'
import { toast } from 'sonner'

/** @remarks Points the tab opened in the click at WhatsApp (Safari blocks a window opened after an await); without one, this page goes there. */
export async function sendQuote(orderId: string, tab: Window | null): Promise<void> {
  const res = await shareOrderQuote(orderId)
  if (!res.ok) {
    tab?.close()
    toast.error(res.error)
    return
  }
  if (tab) {
    tab.opener = null
    tab.location.href = res.href
  } else {
    window.location.href = res.href
  }
}
