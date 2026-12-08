import type { UnitBillingBadge } from '@/domain/billing/unit-plan'
import { Badge } from '@cbrl/design'

const SHORT_LABEL: Record<UnitBillingBadge, string | null> = {
  free: null,
  paid: 'Pro',
  due: 'Pendente',
  paused: 'Pausada',
}

/**
 * @remarks A unit's plan as a short tag (fits a phone row): "Pro", or the
 * payment problem in red. Free units get none. Where even this does not fit
 * (drawer, sidebar trigger), the red `UnitDueDot` stands for the problem.
 */
export function UnitBillingTag({ badge }: { badge: UnitBillingBadge }) {
  const label = SHORT_LABEL[badge]
  if (!label) return null
  const alert = badge === 'due' || badge === 'paused'
  return <Badge variant={alert ? 'destructive' : 'outline'}>{label}</Badge>
}
