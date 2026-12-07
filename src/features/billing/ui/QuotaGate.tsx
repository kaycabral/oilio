'use client'

import { type FreeQuota, quotaReachedMessage } from '@/domain/billing/free-quotas'
import { useOrg, useQuotaReached } from '@/shared/org/org-context'
import { Button } from '@cbrl/design'
import { Lock } from 'lucide-react'
import type { ReactNode } from 'react'
import { useUpgradeDialog } from './UpgradeDialog'

/** @remarks For create triggers built from config: opens the form, or the way to Pro when the limit is used up. */
export function useQuotaGuard(quota: FreeQuota): (open: () => void) => () => void {
  const reached = useQuotaReached(quota)
  const upgrade = useUpgradeDialog()
  return (open) => () => {
    if (!reached) {
      open()
      return
    }
    upgrade({ quota })
  }
}

/** @remarks
 * Swaps a create trigger for the way to Pro once the Free limit is used up, so
 * nobody fills a form the server would refuse.
 */
export function QuotaGate({ quota, children }: { quota: FreeQuota; children: ReactNode }) {
  const reached = useQuotaReached(quota)
  const upgrade = useUpgradeDialog()
  const { freeLimits } = useOrg()
  if (!reached) return children
  const limit = freeLimits?.[quota]
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={() => upgrade({ quota })}
      title={limit === undefined ? undefined : quotaReachedMessage(quota, limit)}
    >
      <Lock aria-hidden />
      Assine o Pro para cadastrar mais
    </Button>
  )
}
