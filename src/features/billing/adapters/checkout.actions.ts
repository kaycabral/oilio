'use server'

import { type BillingCycle, type Tier } from '@/domain/billing/tiers'
import { PAYMENT_RETURN_PARAM } from '@/features/billing/core/payment-return'
import { settingsHash } from '@/features/settings/core/settings-sections'
import { getStripe } from '@/shared/billing/stripe-client'
import { stripePriceId } from '@/shared/billing/stripe-prices'
import { formString } from '@/shared/form-data'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getOrgBilling, getUnitBilling } from '@/shared/org/billing-read'
import { guardCapability } from '@/shared/org/membership'
import { toRoute } from '@/shared/routes'
import { requireEnv } from '@cbrl/env'
import { logger } from '@cbrl/log'
import { redirect } from 'next/navigation'

export type CheckoutResult = { ok: false; error: string }

function parseTier(raw: string): Tier | null {
  return raw === 'pro' ? raw : null
}
function parseCycle(raw: string): BillingCycle | null {
  return raw === 'monthly' || raw === 'annual' ? raw : null
}

function appUrl(): string {
  return requireEnv('NEXT_PUBLIC_SITE_URL')
}

/** @remarks
 * The org's Stripe customer: the stored one, else the one tagged with the org
 * in Stripe, else a new one (idempotent per org). The id reaches `org_billing`
 * through the Stripe webhook, the only writer of that table.
 */
async function resolveStripeCustomer(orgId: string, ownerEmail: string | null): Promise<string> {
  const billing = await getOrgBilling(orgId)
  if (billing.stripeCustomerId) return billing.stripeCustomerId

  const stripe = getStripe()

  const existing = await stripe.customers.search({
    query: `metadata["orgId"]:"${orgId}"`,
    limit: 1,
  })
  const customer =
    existing.data[0] ??
    (await stripe.customers.create(
      { metadata: { orgId }, ...(ownerEmail ? { email: ownerEmail } : {}) },
      { idempotencyKey: `org-billing-customer:${orgId}` },
    ))

  return customer.id
}

export async function startCheckout(formData: FormData): Promise<CheckoutResult> {
  const r = await guardCapability('canManageBilling')
  if (!r.ok) return { ok: false, error: r.error }

  const tier = parseTier(formString(formData, 'tier').trim())
  const cycle = parseCycle(formString(formData, 'cycle').trim())
  if (!tier || !cycle) return { ok: false, error: 'Plano ou ciclo inválido' }

  const priceId = stripePriceId(tier, cycle)
  if (!priceId) return { ok: false, error: 'Plano sem cobrança (Grátis não requer checkout)' }

  const orgId = r.ctx.membership.orgId
  const { activeUnitId: unitId } = await resolveActiveUnit(r.ctx.membership)
  if (!unitId) return { ok: false, error: 'Escolha a unidade antes de assinar.' }

  let checkoutUrl: string
  try {
    const customerId = await resolveStripeCustomer(orgId, r.ctx.session.email)

    const stripe = getStripe()
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      client_reference_id: orgId,
      metadata: { orgId, unitId },
      subscription_data: { metadata: { orgId, unitId } },
      success_url: `${appUrl()}/agenda?${PAYMENT_RETURN_PARAM}=1`,
      cancel_url: `${appUrl()}/agenda${settingsHash('billing')}`,
    })
    if (!session.url) return { ok: false, error: 'Falha ao iniciar o checkout' }
    checkoutUrl = session.url
  } catch (err) {
    logger.error('startCheckout failed', { scope: 'startCheckout', orgId, err })
    return { ok: false, error: 'Não foi possível iniciar o checkout. Tente de novo.' }
  }

  redirect(toRoute(checkoutUrl))
}

/** @remarks
 * One tap from the payment-due banner, for the active unit. An open invoice of
 * the unit's subscription goes to Stripe's own payment page; a live
 * subscription without one goes to the billing portal (never a second
 * subscription); with none to recover, a new Pro checkout at the unit's last
 * cycle. The payment method is always the customer's choice on Stripe's page.
 */
export async function payNow(): Promise<CheckoutResult> {
  const r = await guardCapability('canManageBilling')
  if (!r.ok) return { ok: false, error: r.error }
  const orgId = r.ctx.membership.orgId
  const { activeUnitId: unitId } = await resolveActiveUnit(r.ctx.membership)
  if (!unitId) return { ok: false, error: 'Escolha a unidade antes de pagar.' }
  const [billing, org] = await Promise.all([getUnitBilling(orgId, unitId), getOrgBilling(orgId)])

  if (billing?.stripeSubscriptionId && org.stripeCustomerId) {
    let invoiceUrl: string | null = null
    try {
      const open = await getStripe().invoices.list({
        customer: org.stripeCustomerId,
        subscription: billing.stripeSubscriptionId,
        status: 'open',
        limit: 1,
      })
      invoiceUrl = open.data[0]?.hosted_invoice_url ?? null
    } catch (err) {
      logger.error('payNow invoice lookup failed', { scope: 'payNow', orgId, unitId, err })
    }
    if (invoiceUrl) redirect(toRoute(invoiceUrl))
    if (billing.status !== 'canceled') return manageBilling()
  }

  const form = new FormData()
  form.set('tier', 'pro')
  form.set('cycle', billing?.billingCycle ?? 'monthly')
  return startCheckout(form)
}

export async function manageBilling(): Promise<CheckoutResult> {
  const r = await guardCapability('canManageBilling')
  if (!r.ok) return { ok: false, error: r.error }

  const billing = await getOrgBilling(r.ctx.membership.orgId)
  if (!billing.stripeCustomerId) {
    return { ok: false, error: 'Nenhuma assinatura para gerenciar. Assine um plano primeiro.' }
  }

  const stripe = getStripe()
  const portal = await stripe.billingPortal.sessions.create({
    customer: billing.stripeCustomerId,
    return_url: `${appUrl()}/agenda${settingsHash('billing')}`,
  })
  redirect(toRoute(portal.url))
}
