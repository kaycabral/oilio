'use client'

import type { FreeQuota } from '@/shared/billing/free-quota'
import { useQuotaReached } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import { Button } from '@cbrl/design'
import { Lock } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { toast } from 'sonner'

const QUOTA_LABEL: Record<FreeQuota, string> = {
  customers: 'Limite de clientes do Grátis atingido',
  catalogItems: 'Limite de itens do Grátis atingido',
  categories: 'Limite de categorias do Grátis atingido',
  plans: 'Limite de planos do Grátis atingido',
  subscriptions: 'Limite de assinantes do Grátis atingido',
}

/** @remarks For create triggers built from config: opens the form, or the way to Pro when the limit is used up. */
export function useQuotaGuard(quota: FreeQuota): (open: () => void) => () => void {
  const reached = useQuotaReached(quota)
  const router = useRouter()
  return (open) => () => {
    if (!reached) {
      open()
      return
    }
    toast(QUOTA_LABEL[quota], { description: 'Assine o Pro para cadastrar mais.' })
    router.push(toRoute('/settings/billing'))
  }
}

/** @remarks
 * Swaps a create trigger for the way to Pro once the Free limit is used up, so
 * nobody fills a form the server would refuse.
 */
export function QuotaGate({ quota, children }: { quota: FreeQuota; children: ReactNode }) {
  const reached = useQuotaReached(quota)
  if (!reached) return children
  return (
    <Button asChild variant="secondary" size="sm">
      <Link href={toRoute('/settings/billing')} title={QUOTA_LABEL[quota]}>
        <Lock aria-hidden />
        {QUOTA_LABEL[quota]}
      </Link>
    </Button>
  )
}
