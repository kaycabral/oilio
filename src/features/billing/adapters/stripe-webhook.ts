import { nextPaymentDueSince } from '@/domain/billing/standing'
import type { OrgBillingStatus } from '@/domain/types/org-billing'
import type { StoredUnitBilling } from '@/domain/types/unit-billing'
import { tierFromPriceId } from '@/shared/billing/stripe-prices'
import type { OilioClient } from '@/shared/db/client'
import { orgBillingFromRow, orgBillingToRow } from '@/shared/db/mappers/org-billing'
import { unitBillingFromRow, unitBillingToRow } from '@/shared/db/mappers/unit-billing'
import { must } from '@/shared/db/query'
import { freeOrgBilling } from '@/shared/org/billing-read'
import { logger } from '@cbrl/log'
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

type UnitRef = { orgId: string; unitId: string }

function customerId(
  value: string | Stripe.Customer | Stripe.DeletedCustomer | null,
): string | null {
  if (value === null) return null
  return typeof value === 'string' ? value : value.id
}

function subscriptionId(value: string | Stripe.Subscription | null | undefined): string | null {
  if (!value) return null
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

async function unitBySubscription(db: OilioClient, subId: string | null): Promise<UnitRef | null> {
  if (!subId) return null
  const row = must(
    await db
      .from('unit_billing')
      .select('org_id, unit_id')
      .eq('stripe_subscription_id', subId)
      .maybeSingle(),
  )
  return row ? { orgId: row.org_id, unitId: row.unit_id } : null
}

function refFromMetadata(metadata: Stripe.Metadata | null | undefined): UnitRef | null {
  const orgId = metadata?.orgId
  const unitId = metadata?.unitId
  return orgId && unitId ? { orgId, unitId } : null
}

async function loadUnitBilling(db: OilioClient, ref: UnitRef): Promise<StoredUnitBilling | null> {
  const row = must(
    await db
      .from('unit_billing')
      .select('*')
      .eq('org_id', ref.orgId)
      .eq('unit_id', ref.unitId)
      .maybeSingle(),
  )
  return row ? unitBillingFromRow(row) : null
}

async function unitStillExists(db: OilioClient, ref: UnitRef): Promise<boolean> {
  const [unit, org] = await Promise.all([
    db.from('units').select('id').eq('org_id', ref.orgId).eq('id', ref.unitId).maybeSingle(),
    db.from('orgs').select('erased_at').eq('org_id', ref.orgId).maybeSingle(),
  ])
  return must(unit) !== null && must(org)?.erased_at === null
}

/** @remarks
 * Merges `changes` into the unit's billing row (created on first write). An event
 * for a unit or business deleted since then is acknowledged and ignored.
 */
async function applyChanges(
  db: OilioClient,
  ref: UnitRef,
  changes: Partial<StoredUnitBilling>,
): Promise<boolean> {
  if (!(await unitStillExists(db, ref))) {
    logger.info('billing event for a deleted unit', { scope: 'stripeWebhook', ...ref })
    return false
  }
  const existing = await loadUnitBilling(db, ref)
  const now = new Date().toISOString()
  const status = changes.status ?? existing?.status ?? 'incomplete'
  const next: StoredUnitBilling = {
    tier: 'pro',
    billingCycle: null,
    stripeSubscriptionId: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    createdAt: now,
    ...existing,
    ...changes,
    orgId: ref.orgId,
    unitId: ref.unitId,
    status,
    paymentDueSince: nextPaymentDueSince(existing?.paymentDueSince ?? null, status, now),
    updatedAt: now,
  }
  must(
    await db.from('unit_billing').upsert(unitBillingToRow(next), { onConflict: 'org_id,unit_id' }),
  )
  return true
}

/** @remarks Keeps the org's Stripe customer on `org_billing` (one customer per org). */
async function bindCustomer(db: OilioClient, orgId: string, stripeCustomerId: string | null) {
  if (!stripeCustomerId) return
  const row = must(await db.from('org_billing').select('*').eq('org_id', orgId).maybeSingle())
  const existing = row ? orgBillingFromRow(row) : freeOrgBilling(orgId)
  if (existing.stripeCustomerId === stripeCustomerId) return
  const now = new Date().toISOString()
  must(
    await db.from('org_billing').upsert(
      orgBillingToRow({
        ...existing,
        stripeCustomerId,
        createdAt: existing.createdAt || now,
        updatedAt: now,
      }),
      { onConflict: 'org_id' },
    ),
  )
}

function fieldsFromSubscription(sub: Stripe.Subscription): Partial<StoredUnitBilling> {
  const item = sub.items.data[0]
  const priceId = item?.price.id
  const resolved = priceId ? tierFromPriceId(priceId) : null

  const fields: Partial<StoredUnitBilling> = {
    status: mapStatus(sub.status),
    stripeSubscriptionId: sub.id,
    currentPeriodEnd: toIso(item?.current_period_end),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
  }
  if (resolved && resolved.tier !== 'free') {
    fields.tier = resolved.tier
    fields.billingCycle = resolved.cycle
  }
  return fields
}

async function refForSubscription(
  db: OilioClient,
  sub: Stripe.Subscription,
): Promise<UnitRef | null> {
  return (await unitBySubscription(db, sub.id)) ?? refFromMetadata(sub.metadata)
}

async function handleSubscriptionChange(
  db: OilioClient,
  sub: Stripe.Subscription,
  canceled: boolean,
): Promise<void> {
  const ref = await refForSubscription(db, sub)
  if (!ref) {
    logger.warn('subscription without a unit', { scope: 'stripeWebhook', subscriptionId: sub.id })
    return
  }
  const changes = fieldsFromSubscription(sub)
  if (canceled) changes.status = 'canceled'
  if (await applyChanges(db, ref, changes))
    await bindCustomer(db, ref.orgId, customerId(sub.customer))
}

async function handleCheckoutCompleted(
  db: OilioClient,
  session: Stripe.Checkout.Session,
  retrieveSubscription: (id: string) => Promise<Stripe.Subscription>,
): Promise<void> {
  const subId = subscriptionId(session.subscription)
  if (!subId) return
  const sub = await retrieveSubscription(subId)
  const ref = refFromMetadata(session.metadata) ?? (await refForSubscription(db, sub))
  if (!ref) {
    logger.warn('checkout without a unit', { scope: 'stripeWebhook', sessionId: session.id })
    return
  }
  if (await applyChanges(db, ref, fieldsFromSubscription(sub)))
    await bindCustomer(db, ref.orgId, customerId(sub.customer) ?? customerId(session.customer))
}

function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  return subscriptionId(invoice.parent?.subscription_details?.subscription)
}

async function handlePaymentFailed(db: OilioClient, invoice: Stripe.Invoice): Promise<void> {
  const ref = await unitBySubscription(db, invoiceSubscriptionId(invoice))
  if (!ref) return
  await applyChanges(db, ref, { status: 'past_due' })
}

async function handleAsyncPaymentFailed(
  db: OilioClient,
  session: Stripe.Checkout.Session,
): Promise<void> {
  const ref =
    refFromMetadata(session.metadata) ??
    (await unitBySubscription(db, subscriptionId(session.subscription)))
  if (!ref) return
  await applyChanges(db, ref, { status: 'past_due' })
}

/** @remarks
 * Applies a verified Stripe event to the billing of the unit the subscription
 * pays for (`unit_billing`). `db` is the service client the webhook route owns
 * (the table has no user writers).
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
    case 'customer.subscription.deleted': {
      const current = await deps.retrieveSubscription(event.data.object.id)
      await handleSubscriptionChange(
        db,
        current,
        event.type === 'customer.subscription.deleted' || current.status === 'canceled',
      )
      return
    }
    case 'invoice.payment_failed':
      await handlePaymentFailed(db, event.data.object)
      return
    default:
      return
  }
}
