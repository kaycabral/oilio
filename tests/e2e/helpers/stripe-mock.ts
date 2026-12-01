import { STRIPE_API_VERSION } from '@/shared/billing/stripe-api-version'
import { must } from '@/shared/db/query'
import Stripe from 'stripe'
import { adminDb } from './admin-db'

import { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } from './secrets'

export function stripeApiBase(): string {
  const base = process.env.STRIPE_API_BASE
  if (!base) {
    throw new Error("STRIPE_API_BASE is not set — launch E2E through 'pnpm test:e2e'.")
  }
  return base
}

export function stripeMock(): Stripe {
  const url = new URL(stripeApiBase())
  return new Stripe(STRIPE_SECRET_KEY, {
    apiVersion: STRIPE_API_VERSION,
    host: url.hostname,
    port: Number(url.port),
    protocol: 'http',
  })
}

export function signedWebhook(event: Record<string, unknown>): {
  body: string
  signature: string
} {
  const body = JSON.stringify(event)
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload: body,
    secret: STRIPE_WEBHOOK_SECRET,
  })
  return { body, signature }
}

export async function releaseStripeCustomer(stripeCustomerId: string): Promise<void> {
  const db = adminDb()
  must(
    await db.from('org_billing_stripe_index').delete().eq('stripe_customer_id', stripeCustomerId),
  )
  must(
    await db
      .from('org_billing')
      .update({ stripe_customer_id: null })
      .eq('stripe_customer_id', stripeCustomerId),
  )
}

export async function readStripeBinding(
  orgId: string,
): Promise<{ stripeCustomerId: string | null; tier: string | null }> {
  const row = must(
    await adminDb()
      .from('org_billing')
      .select('stripe_customer_id, tier')
      .eq('org_id', orgId)
      .maybeSingle(),
  )
  return { stripeCustomerId: row?.stripe_customer_id ?? null, tier: row?.tier ?? null }
}
