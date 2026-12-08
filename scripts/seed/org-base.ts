// Shared write primitives every org module composes. Each one writes the state
// rows directly (ADR 0022) through the service-role Data API client and the
// app's row mappers, so every row matches what the app itself would persist.
// PII (user identity) lands in the `users` table.
//
// The multi-row cascades (member-operation onboarding, closed sale) live in
// their own helpers (`member-operation.ts`, `closed-sale.ts`).

import {
  buildPlanSnapshot,
  type AgendaBlock,
  type Appointment,
  type CashMovement,
  type CatalogProductItem,
  type CatalogServiceItem,
  type Category,
  type Charge,
  type ChargeStatus,
  type FixedCost,
  type StoredOrg,
  type StoredUnit,
  type Subscription,
  type SubscriptionPlan,
} from '@/domain'
import type { BillingCycle } from '@/domain/billing/tiers'
import { agendaBlockToRow } from '@/shared/db/mappers/agenda-block'
import { appointmentFromRow, appointmentToRow } from '@/shared/db/mappers/appointment'
import { cashMovementToRow } from '@/shared/db/mappers/cash-movement'
import { catalogItemToRow, catalogItemUnitRows } from '@/shared/db/mappers/catalog-item'
import { categoryToRow } from '@/shared/db/mappers/category'
import { chargeToRow } from '@/shared/db/mappers/charge'
import { customerToRow } from '@/shared/db/mappers/customer'
import { fixedCostToRow } from '@/shared/db/mappers/fixed-cost'
import { membershipToRow } from '@/shared/db/mappers/membership'
import { orgToRow } from '@/shared/db/mappers/org'
import { orgBillingToRow } from '@/shared/db/mappers/org-billing'
import { subscriptionToRow } from '@/shared/db/mappers/subscription'
import {
  subscriptionPlanIncludedCategoryRows,
  subscriptionPlanIncludedItemRows,
  subscriptionPlanToRow,
  subscriptionPlanUnitAllowlistRows,
} from '@/shared/db/mappers/subscription-plan'
import { unitToRow } from '@/shared/db/mappers/unit'
import { unitBillingToRow } from '@/shared/db/mappers/unit-billing'
import { must } from '@/shared/db/query'
import { buildMembership, buildStoredCustomer, buildUser } from '@/shared/fixtures/domain-builders'
import { memberIdOf, patchUserOrg, putUser, seedDb } from './db'
import { activateBillingViaStripe, hasStripeTestKey } from './stripe-live'

// Org + owner: the owner's global `users` identity first (orgs reference it),
// then the org row and the owner membership.
export async function seedOrgWithOwner(args: {
  org: StoredOrg
  owner: { uid: string; displayName: string; mobile: string }
  now: string
}): Promise<void> {
  const { org, owner, now } = args
  const db = seedDb()
  await putUser(
    buildUser(owner.uid, now, {
      displayName: owner.displayName,
      completionCompleted: true,
      mobile: owner.mobile,
      currentOrgId: null,
    }),
  )
  must(await db.from('orgs').insert(orgToRow(org)))
  must(
    await db
      .from('memberships')
      .insert(membershipToRow(buildMembership(org.id, owner.uid, now, { role: 'owner' }))),
  )
  await patchUserOrg(owner.uid, org.id, now)
}

export async function seedUnit(
  unit: StoredUnit,
  _actorId: string,
  contact?: { mobile: string },
): Promise<void> {
  must(
    await seedDb()
      .from('units')
      .insert({ ...unitToRow(unit), mobile: contact?.mobile ?? null }),
  )
}

export async function seedCategory(category: Category, _actorId: string): Promise<void> {
  must(await seedDb().from('categories').insert(categoryToRow(category)))
}

export async function seedCatalogItem(
  item: CatalogServiceItem | CatalogProductItem,
  _actorId: string,
): Promise<void> {
  const db = seedDb()
  must(await db.from('catalog_items').insert(catalogItemToRow(item)))
  const units = catalogItemUnitRows(item)
  if (units.length > 0) must(await db.from('catalog_item_units').insert(units))
}

export async function seedPlan(plan: SubscriptionPlan, _actorId: string): Promise<void> {
  const db = seedDb()
  must(await db.from('subscription_plans').insert(subscriptionPlanToRow(plan)))
  const items = subscriptionPlanIncludedItemRows(plan)
  if (items.length > 0) must(await db.from('plan_included_items').insert(items))
  const categories = subscriptionPlanIncludedCategoryRows(plan)
  if (categories.length > 0) must(await db.from('plan_included_categories').insert(categories))
  const allowlist = subscriptionPlanUnitAllowlistRows(plan)
  if (allowlist.length > 0) must(await db.from('plan_unit_allowlist').insert(allowlist))
}

// Assinatura Oilio (brief 0072/0073). A Negócio with no org_billing row is Free,
// so the rich demo org needs a PAID tier for the gated surfaces to show up. With
// a Stripe TEST secret it activates a REAL subscription in the test account and
// stores the real Stripe ids; otherwise it writes a tier-only row.
//
// Per-unit billing (#240): every unit gets its own paid row; call it after the
// units exist. With a live test subscription it backs the first unit.
export async function seedOrgBilling(args: {
  orgId: string
  orgName: string
  tier: 'pro'
  billingCycle: BillingCycle
  unitIds: readonly string[]
  actorId: string
  now: string
  dueUnitIds?: readonly string[]
}): Promise<void> {
  const { orgId, orgName, tier, billingCycle, unitIds, now, dueUnitIds = [] } = args

  const live = hasStripeTestKey()
    ? await activateBillingViaStripe({ orgId, orgName, tier, cycle: billingCycle, unitQuantity: 1 })
    : null

  must(
    await seedDb()
      .from('unit_billing')
      .upsert(
        unitIds.map((unitId, i) =>
          unitBillingToRow({
            orgId,
            unitId,
            tier,
            status: dueUnitIds.includes(unitId) ? 'past_due' : 'active',
            billingCycle: live?.billingCycle ?? billingCycle,
            stripeSubscriptionId: i === 0 ? (live?.stripeSubscriptionId ?? null) : null,
            currentPeriodEnd: live?.currentPeriodEnd ?? null,
            cancelAtPeriodEnd: false,
            paymentDueSince: dueUnitIds.includes(unitId) ? now : null,
            createdAt: now,
            updatedAt: now,
          }),
        ),
        { onConflict: 'org_id,unit_id' },
      ),
  )

  must(
    await seedDb()
      .from('org_billing')
      .upsert(
        orgBillingToRow({
          id: orgId,
          orgId,
          tier,
          status: live?.status ?? 'active',
          billingCycle: live?.billingCycle ?? billingCycle,
          unitQuantity: 1,
          stripeCustomerId: live?.stripeCustomerId ?? null,
          stripeSubscriptionId: live?.stripeSubscriptionId ?? null,
          currentPeriodEnd: live?.currentPeriodEnd ?? null,
          cancelAtPeriodEnd: live?.cancelAtPeriodEnd ?? false,
          paymentDueSince: null,
          createdAt: now,
          updatedAt: now,
        }),
        { onConflict: 'org_id' },
      ),
  )
}

// Customer = global `users` identity (PII) + the per-org customer row + the
// identity→org reverse link (`org_links`) so a seeded customer who logs in is
// routed to /me.
export async function seedCustomer(args: {
  id: string
  orgId: string
  userId: string
  displayName: string
  mobile: string | null
  birthDate: string | null
  now: string
  actorId: string
}): Promise<void> {
  await putUser(
    buildUser(args.userId, args.now, {
      displayName: args.displayName,
      completionCompleted: args.mobile !== null && args.birthDate !== null,
      mobile: args.mobile,
      birthDate: args.birthDate,
    }),
  )
  const db = seedDb()
  must(
    await db
      .from('customers')
      .insert(customerToRow(buildStoredCustomer(args.id, args.orgId, args.userId, args.now))),
  )
  must(
    await db
      .from('org_links')
      .upsert(
        { user_id: args.userId, org_id: args.orgId, linked_at: args.now },
        { onConflict: 'user_id,org_id', ignoreDuplicates: true },
      ),
  )
}

// Active subscription carrying the frozen plan snapshot of the plan definition.
export async function seedSubscription(args: {
  id: string
  orgId: string
  unitId: string
  customerId: string
  customerUserId: string | null
  plan: SubscriptionPlan
  periodStart: string
  periodEnd: string
  nextChargeDate: string | null
  pastDueThreshold?: number
  actorId: string
}): Promise<void> {
  const subscription: Subscription = {
    id: args.id,
    orgId: args.orgId,
    unitId: args.unitId,
    customerId: args.customerId,
    customerUserId: args.customerUserId,
    plan: buildPlanSnapshot(args.plan),
    status: 'active',
    currentPeriod: { startAt: args.periodStart, endAt: args.periodEnd, consumed: 0 },
    cancelAtPeriodEnd: false,
    nextChargeDate: args.nextChargeDate,
    pastDueCycles: 0,
    pastDueThreshold: args.pastDueThreshold ?? 2,
    cancellationReason: null,
    cancelledAt: null,
    createdAt: args.periodStart,
    updatedAt: args.periodStart,
  }
  must(await seedDb().from('subscriptions').insert(subscriptionToRow(subscription)))
}

export async function seedAppointment(appointment: Appointment, _actorId: string): Promise<void> {
  const memberId = await memberIdOf(appointment.orgId, appointment.memberOperationId)
  if (memberId === null) {
    throw new Error(`seedAppointment: no member behind ${appointment.memberOperationId}`)
  }
  must(await seedDb().from('appointments').insert(appointmentToRow(appointment, memberId)))
}

function withOutcome(
  current: Appointment,
  outcome: 'completed' | 'cancelled' | 'no_show',
  atIso: string,
  actorId: string,
): Appointment {
  if (outcome === 'completed') return { ...current, status: 'completed', updatedAt: atIso }
  if (outcome === 'no_show') {
    return {
      ...current,
      status: 'no_show',
      noShowMarkedAt: atIso,
      noShowMarkedBy: actorId,
      updatedAt: atIso,
    }
  }
  return {
    ...current,
    status: 'cancelled',
    cancelledBy: 'staff',
    cancelledAt: atIso,
    cancelledNoticeMinutes: 0,
    updatedAt: atIso,
  }
}

// A past appointment must carry a terminal outcome, not linger `scheduled` (#B2).
export async function seedAppointmentOutcome(args: {
  orgId: string
  appointmentId: string
  outcome: 'scheduled' | 'completed' | 'cancelled' | 'no_show'
  atIso: string
  actorId: string
}): Promise<void> {
  const { orgId, appointmentId, outcome, atIso, actorId } = args
  if (outcome === 'scheduled') return
  const db = seedDb()
  const row = must(
    await db.from('appointments').select('*').eq('org_id', orgId).eq('id', appointmentId).single(),
  )
  const next = withOutcome(appointmentFromRow(row), outcome, atIso, actorId)
  must(
    await db
      .from('appointments')
      .update(appointmentToRow(next, row.member_id))
      .eq('org_id', orgId)
      .eq('id', appointmentId),
  )
}

export async function seedAgendaBlock(block: AgendaBlock, _actorId: string): Promise<void> {
  const memberId = await memberIdOf(block.orgId, block.memberOperationId)
  must(
    await seedDb()
      .from('agenda_blocks')
      .insert({ ...agendaBlockToRow(block), member_id: memberId }),
  )
}

export async function seedCashMovement(movement: CashMovement, _actorId: string): Promise<void> {
  must(await seedDb().from('cash_movements').insert(cashMovementToRow(movement)))
}

// A recurring fixed cost (Starlink, accounting, cloud…) with a versioned
// vigência: `effectiveFrom`/`effectiveTo` bound the competence months the Razão
// expands it into. The unit must already exist.
export async function seedFixedCost(cost: FixedCost, _actorId: string): Promise<void> {
  must(await seedDb().from('fixed_costs').insert(fixedCostToRow(cost)))
}

function buildSeedCharge(args: {
  id: string
  orgId: string
  unitId: string
  subscriptionId: string
  customerId: string
  amountCents: number
  periodStartAt: string
  periodEndAt: string
  dueDate: string
  status: ChargeStatus
  paidAt: string | null
  failedAt: string | null
  failureReason: string | null
  attempts: number
  actorId: string
  now: string
}): Charge {
  return {
    id: args.id,
    orgId: args.orgId,
    unitId: args.unitId,
    subscriptionId: args.subscriptionId,
    customerId: args.customerId,
    amountCents: args.amountCents,
    periodStartAt: args.periodStartAt,
    periodEndAt: args.periodEndAt,
    dueDate: args.dueDate,
    status: args.status,
    attempts: args.attempts,
    paidAt: args.paidAt,
    failedAt: args.failedAt,
    failureReason: args.failureReason,
    refundedAt: null,
    lastActorUid: args.actorId,
    createdAt: args.now,
    updatedAt: args.now,
  }
}

// Bill a freshly-created subscription and leave it in its lifecycle state. Every
// client PAID on signup (first charge `paid` at its `periodStartAt` competence,
// which is what the Razão recognizes as revenue); the state then diverges on the
// NEXT cycle:
//   • active    → only the paid first charge.
//   • past_due  → a second charge `recovering` (card declined) + sub `past_due`.
//   • cancelled → sub `cancelled` by the operator.
export async function seedSubscriptionCharges(args: {
  orgId: string
  subscriptionId: string
  unitId: string
  customerId: string
  amountCents: number
  periodStart: string
  periodEnd: string
  nextPeriodEnd: string
  state: 'active' | 'past_due' | 'cancelled'
  actorId: string
  now: string
}): Promise<void> {
  const { orgId, subscriptionId, unitId, customerId, amountCents, actorId, now } = args
  const db = seedDb()

  const paid = buildSeedCharge({
    id: `${subscriptionId}-charge-1`,
    orgId,
    unitId,
    subscriptionId,
    customerId,
    amountCents,
    periodStartAt: args.periodStart,
    periodEndAt: args.periodEnd,
    dueDate: args.periodStart,
    status: 'paid',
    paidAt: args.periodStart,
    failedAt: null,
    failureReason: null,
    attempts: 1,
    actorId,
    now,
  })
  must(await db.from('charges').insert(chargeToRow(paid)))

  if (args.state === 'active') return

  if (args.state === 'cancelled') {
    must(
      await db
        .from('subscriptions')
        .update({ status: 'cancelled', cancelled_at: now, next_charge_date: null, updated_at: now })
        .eq('org_id', orgId)
        .eq('id', subscriptionId),
    )
    return
  }

  const failed = buildSeedCharge({
    id: `${subscriptionId}-charge-2`,
    orgId,
    unitId,
    subscriptionId,
    customerId,
    amountCents,
    periodStartAt: args.periodEnd,
    periodEndAt: args.nextPeriodEnd,
    dueDate: args.periodEnd,
    status: 'recovering',
    paidAt: null,
    failedAt: now,
    failureReason: 'card_declined',
    attempts: 1,
    actorId,
    now,
  })
  must(await db.from('charges').insert(chargeToRow(failed)))
  must(
    await db
      .from('subscriptions')
      .update({ status: 'past_due', past_due_cycles: 1, updated_at: now })
      .eq('org_id', orgId)
      .eq('id', subscriptionId),
  )
}
