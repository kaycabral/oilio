'use client'

import { startCheckout } from '@/features/billing/adapters/checkout.actions'
import { useTransition } from 'react'
import { toast } from 'sonner'

/** @remarks
 * Every "Fazer upgrade" goes straight to Stripe's checkout on the monthly Pro,
 * with no stop in Settings: the fewest taps for someone who wants to pay. The
 * annual cycle stays offered in Settings › Plano.
 */
export function useUpgradeCheckout(): { upgrade: () => void; pending: boolean } {
  const [pending, startTransition] = useTransition()
  const upgrade = () => {
    if (pending) return
    startTransition(async () => {
      const form = new FormData()
      form.set('tier', 'pro')
      form.set('cycle', 'monthly')
      const res = await startCheckout(form)
      if (!res.ok) toast.error(res.error)
    })
  }
  return { upgrade, pending }
}
