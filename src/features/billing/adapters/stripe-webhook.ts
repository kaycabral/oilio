import { nextPaymentDueSince } from '@/domain/billing/standing'
import type { OrgBillingStatus, StoredOrgBilling } from '@/domain/types/org-billing'
import { tierFromPriceId } from '@/shared/billing/stripe-prices'
import type { OilioClient } from '@/shared/db/client'
import { orgBillingFromRow, orgBillingToRow } from '@/shared/db/mappers/org-billing'
import { must } from '@/shared/db/query'
import { freeOrgBilling } from '@/shared/org/billing-read'
import 'server-only'
import type Stripe from 'stripe'

const HANDLED_EVENTS = new Set<Stripe.Event['type']>([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.payment_failed',
])

export function isHandledEvent(type: Stripe.Event['type']): boolean {
  return HANDLED_EVENTS.has(type)
}

async function orgIdFromCustomer(
  db: OilioClient,
  customerId: string | null,
): Promise<string | null> {
  if (!customerId) return null
  const row = must(
    await db
      .from('org_billing')
      .select('org_id')
      .eq('stripe_customer_id', customerId)
      .maybeSingle(),
  )
  return row?.org_id ?? null
}

async function loadBilling(db: OilioClient, orgId: string): Promise<StoredOrgBilling> {
  const row = must(await db.from('org_billing').select('*').eq('org_id', orgId).maybeSingle())
  return row ? orgBillingFromRow(row) : freeOrgBilling(orgId)
}

async function saveBilling(db: OilioClient, billing: StoredOrgBilling): Promise<void> {
  must(await db.from('org_billing').upsert(orgBillingToRow(billing), { onConflict: 'org_id' }))
}

function customerId(
  value: string | Stripe.Customer | Stripe.DeletedCustomer | null,
): string | null {
  if (value === null) return null
  return typeof value === 'string' ? value : value.id
}

function toIso(epochSeconds: number | null | undefined): string | null {
  if (epochSeconds === null || epochSeconds === undefined) return null
  return new Date(epochSeconds * 1000).toISOString()
}

function mapStatus(status: Stripe.Subscription.Status): OrgBillingStatus {
  switch (status) {
    case 'active':
      return 'active'
    case 'trialing':
      return 'trialing'
    case 'past_due':
      return 'past_due'
    case 'canceled':
    case 'unpaid':
      return 'canceled'
    default:
      return 'incomplete'
  }
}

function fieldsFromSubscription(sub: Stripe.Subscription): Partial<StoredOrgBilling> {
  const item = sub.items.data[0]
  const priceId = item?.price.id
  const resolved = priceId ? tierFromPriceId(priceId) : null

  const fields: Partial<StoredOrgBilling> = {
    status: mapStatus(sub.status),
    stripeCustomerId: customerId(sub.customer),
    stripeSubscriptionId: sub.id,
    unitQuantity: item?.quantity ?? 1,
    currentPeriodEnd: toIso(item?.current_period_end),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
  }
  if (resolved) {
    fields.tier = resolved.tier
    fields.billingCycle = resolved.cycle
  }
  return fields
}

/** @remarks Merges `changes` into the org's billing row (created on first write). */
async function applyChanges(
  db: OilioClient,
  orgId: string,
  changes: Partial<StoredOrgBilling>,
): Promise<void> {
  const existing = await loadBilling(db, orgId)
  const now = new Date().toISOString()
  const status = changes.status ?? existing.status
  await saveBilling(db, {
    ...existing,
    ...changes,
    paymentDueSince: nextPaymentDueSince(existing.paymentDueSince, status, now),
    id: orgId,
    orgId,
    createdAt: existing.createdAt || now,
    updatedAt: now,
  })
}

async function handleSubscriptionChange(
  db: OilioClient,
  sub: Stripe.Subscription,
  canceled: boolean,
): Promise<void> {
  const orgId = sub.metadata.orgId || (await orgIdFromCustomer(db, customerId(sub.customer)))
  if (!orgId) return
  const changes = fieldsFromSubscription(sub)
  if (canceled) {
    changes.tier = 'free'
    changes.status = 'canceled'
  }
  await applyChanges(db, orgId, changes)
}

async function handleCheckoutCompleted(
  db: OilioClient,
  session: Stripe.Checkout.Session,
  retrieveSubscription: (id: string) => Promise<Stripe.Subscription>,
): Promise<void> {
  const orgId = await orgIdFromSession(db, session)
  if (!orgId) return

  const subId =
    typeof session.subscription === 'string' ? session.subscription : session.subscription?.id
  if (!subId) return

  const sub = await retrieveSubscription(subId)
  const existing = await loadBilling(db, orgId)
  const subFields = fieldsFromSubscription(sub)
  await applyChanges(db, orgId, {
    ...subFields,
    tier: subFields.tier ?? existing.tier,
    billingCycle: subFields.billingCycle ?? existing.billingCycle,
    status: subFields.status ?? 'active',
    stripeCustomerId: subFields.stripeCustomerId ?? existing.stripeCustomerId,
  })
}

async function handlePaymentFailed(db: OilioClient, invoice: Stripe.Invoice): Promise<void> {
  const orgId = await orgIdFromCustomer(db, customerId(invoice.customer))
  if (!orgId) return
  await applyChanges(db, orgId, { status: 'past_due' })
}

async function orgIdFromSession(
  db: OilioClient,
  session: Stripe.Checkout.Session,
): Promise<string | null> {
  return (
    session.client_reference_id ||
    session.metadata?.orgId ||
    (await orgIdFromCustomer(db, customerId(session.customer)))
  )
}

async function handleAsyncPaymentFailed(
  db: OilioClient,
  session: Stripe.Checkout.Session,
): Promise<void> {
  const orgId = await orgIdFromSession(db, session)
  if (!orgId) return
  await applyChanges(db, orgId, { status: 'past_due' })
}

/** @remarks
 * Applies a verified Stripe event to `org_billing`. `db` is the service
 * client the webhook route owns (the table has no user writers).
 */
export async function handleStripeEvent(
  event: Stripe.Event,
  deps: {
    db: OilioClient
    retrieveSubscription: (id: string) => Promise<Stripe.Subscription>
  },
): Promise<void> {
  const { db } = deps
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      await handleCheckoutCompleted(db, event.data.object, deps.retrieveSubscription)
      return
    case 'checkout.session.async_payment_failed':
      await handleAsyncPaymentFailed(db, event.data.object)
      return
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      await handleSubscriptionChange(db, event.data.object, false)
      return
    case 'customer.subscription.deleted':
      await handleSubscriptionChange(db, event.data.object, true)
      return
    case 'invoice.payment_failed':
      await handlePaymentFailed(db, event.data.object)
      return
    default:
      return
  }
}
