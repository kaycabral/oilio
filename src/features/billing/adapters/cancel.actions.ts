'use server'

import { getStripe } from '@/shared/billing/stripe-client'
import { track } from '@/shared/lib/track'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getUnitBilling } from '@/shared/org/billing-read'
import { guardCapability } from '@/shared/org/membership'
import { logger } from '@cbrl/log'

export type CancelResult = { ok: true } | { ok: false; error: string }

export async function cancelSubscription(): Promise<CancelResult> {
  const r = await guardCapability('canManageBilling')
  if (!r.ok) return { ok: false, error: r.error }

  const orgId = r.ctx.membership.orgId
  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  const billing = activeUnitId ? await getUnitBilling(orgId, activeUnitId) : null
  if (!billing?.stripeSubscriptionId || billing.status === 'canceled') {
    return { ok: false, error: 'Nenhuma assinatura ativa para cancelar.' }
  }

  try {
    const stripe = getStripe()
    await stripe.subscriptions.update(billing.stripeSubscriptionId, {
      cancel_at_period_end: true,
    })
  } catch (err) {
    logger.error('cancelSubscription failed', { scope: 'cancelSubscription', orgId, err })
    return { ok: false, error: 'Não foi possível cancelar agora. Tente de novo.' }
  }

  track('billing_cancel_confirmed', { org_id: orgId, user_id: r.ctx.session.uid })
  return { ok: true }
}
