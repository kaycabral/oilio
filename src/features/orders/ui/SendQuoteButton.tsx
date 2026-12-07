'use client'

import { shareOrderQuote } from '@/features/orders/adapters/share-quote.actions'
import { Button, WhatsappIcon } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { toast } from 'sonner'

/** @remarks Opens the tab before awaiting the server so the browser treats it as the click's popup (Safari blocks a window opened after an await), then points it at WhatsApp. */
export function SendQuoteButton({
  orderId,
  disabledReason,
}: {
  orderId: string
  disabledReason: string | null
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function send() {
    const tab = window.open('', '_blank')
    startTransition(async () => {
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
      router.refresh()
    })
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      onClick={send}
      disabled={disabledReason !== null}
      title={disabledReason ?? undefined}
      pending={pending}
      pendingLabel="Preparando…"
    >
      <WhatsappIcon aria-hidden="true" />
      Enviar no WhatsApp
    </Button>
  )
}
