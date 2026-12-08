import type { Capability } from '@/domain/billing/capabilities'
import { UpgradeCta } from '@/features/billing/ui/UpgradeGate'
import { Main } from '@cbrl/design'

/** @remarks A page the unit's plan does not include: the lock and the way to Pro, never a 404. */
export function LockedPage({ capability }: { capability: Capability }) {
  return (
    <Main width="default">
      <UpgradeCta capability={capability} />
    </Main>
  )
}
