'use client'

import {
  type FreeQuota,
  QUOTA_REACHED_TITLE,
  quotaReachedMessage,
} from '@/domain/billing/free-quotas'
import type { BillingCycle } from '@/domain/billing/tiers'
import { startCheckout } from '@/features/billing/adapters/checkout.actions'
import { useOrg } from '@/shared/org/org-context'
import {
  Button,
  Dialog,
  SegmentedControl,
  SegmentedControlItem,
  SheetDialogContent,
} from '@cbrl/design'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
  useTransition,
} from 'react'
import { toast } from 'sonner'

export type UpgradeReason = { quota: FreeQuota; detail?: string }

const UpgradeDialogContext = createContext<((reason: UpgradeReason) => void) | null>(null)

/** @remarks Opens the way to Pro from any Free limit, without leaving the screen. */
export function useUpgradeDialog(): (reason: UpgradeReason) => void {
  const open = useContext(UpgradeDialogContext)
  if (!open) throw new Error('useUpgradeDialog outside UpgradeDialogProvider')
  return open
}

export function UpgradeDialogProvider({ children }: { children: ReactNode }) {
  const [reason, setReason] = useState<UpgradeReason | null>(null)
  const open = useCallback((next: UpgradeReason) => setReason(next), [])
  return (
    <UpgradeDialogContext.Provider value={open}>
      {children}
      {reason ? <UpgradeDialog reason={reason} onClose={() => setReason(null)} /> : null}
    </UpgradeDialogContext.Provider>
  )
}

function UpgradeDialog({ reason, onClose }: { reason: UpgradeReason; onClose: () => void }) {
  const { membership, freeLimits } = useOrg()
  const canSubscribe = membership.permissions.canManageBilling
  const [cycle, setCycle] = useState<BillingCycle>('annual')
  const [pending, startTransition] = useTransition()
  const limit = freeLimits?.[reason.quota] ?? null

  function subscribe() {
    startTransition(async () => {
      const form = new FormData()
      form.set('tier', 'pro')
      form.set('cycle', cycle)
      const res = await startCheckout(form)
      if (!res.ok) toast.error(res.error)
    })
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <SheetDialogContent title={QUOTA_REACHED_TITLE}>
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground">
            {reason.detail ?? (limit === null ? null : quotaReachedMessage(reason.quota, limit))}
          </p>
          <p className="text-muted-foreground pb-2">
            O Pro também libera assinaturas, comissões, copiloto e relatórios. Você só paga pelas
            unidades que usar.
          </p>
          {canSubscribe ? (
            <>
              <SegmentedControl
                value={cycle}
                onValueChange={(value) => {
                  if (value === 'monthly' || value === 'annual') setCycle(value)
                }}
                aria-label="Ciclo de cobrança"
                className="w-full"
              >
                <SegmentedControlItem value="monthly">Mensal</SegmentedControlItem>
                <SegmentedControlItem value="annual">Anual (2 meses grátis)</SegmentedControlItem>
              </SegmentedControl>
              <Button size="lg" onClick={subscribe} disabled={pending}>
                {pending ? 'Redirecionando…' : 'Assinar o Pro'}
              </Button>
              <Button variant="ghost" onClick={onClose}>
                Agora não
              </Button>
            </>
          ) : (
            <>
              <p className="text-muted-foreground">Peça ao dono do negócio para assinar o Pro.</p>
              <Button variant="ghost" onClick={onClose}>
                Entendi
              </Button>
            </>
          )}
        </div>
      </SheetDialogContent>
    </Dialog>
  )
}
