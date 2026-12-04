'use server'

import type { MessageTemplate } from '@/domain'
import { operatesCrossUnit } from '@/domain'
import type { BillingCycle, Tier } from '@/domain/billing/tiers'
import {
  loadOrganizationsData,
  type OrganizationsData,
} from '@/features/company/adapters/load-organizations'
import { listMessageTemplates } from '@/features/notifications/adapters/message-templates'
import { loadRolesSnapshot, type RolesSnapshot } from '@/features/roles/adapters/load-roles'
import { loadTeamSnapshot, type TeamSnapshot } from '@/features/team/adapters/load-team'
import { getSessionUser } from '@/shared/auth/session'
import type { InvoiceSummary, PaymentMethodSummary } from '@/shared/billing/billing-details'
import { getDefaultPaymentMethod, listRecentInvoices } from '@/shared/billing/billing-details'
import type { LinkedEstablishment } from '@/shared/identity/org-links'
import { listMyCustomerEstablishments } from '@/shared/identity/org-links'
import { track } from '@/shared/lib/track'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getOrgBilling, isBillingEnabled } from '@/shared/org/billing-read'
import { getActiveOrgContext, hasMembershipCapability } from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { countBillableUnits, listUnitsForOrg } from '@/shared/org/unit-read'
import { isSupabaseConfigured } from '@cbrl/supabase'

export type SettingsLoadResult<T> = { ok: true; data: T } | { ok: false; redirectTo: string }

export type OrganizationsSectionData = OrganizationsData

export async function loadOrganizationsSection(): Promise<
  SettingsLoadResult<OrganizationsSectionData>
> {
  const auth = await requireMemberContext()
  if (!auth.ok) return auth
  if (!operatesCrossUnit(auth.ctx.membership)) return { ok: false, redirectTo: '/agenda' }

  track('settings_section_viewed', {
    org_id: auth.ctx.membership.orgId,
    user_id: auth.session.uid,
    section: 'organizations',
  })

  const data = await loadOrganizationsData(auth.ctx.membership)
  return data ? { ok: true, data } : { ok: false, redirectTo: '/onboarding' }
}

export type TeamSectionData = TeamSnapshot

export async function loadTeamSection(): Promise<SettingsLoadResult<TeamSectionData>> {
  const auth = await requireMemberContext()
  if (!auth.ok) return auth
  if (!auth.ctx.membership.permissions.canManageOperators)
    return { ok: false, redirectTo: '/agenda' }

  track('settings_section_viewed', {
    org_id: auth.ctx.membership.orgId,
    user_id: auth.session.uid,
    section: 'team',
  })

  const { activeUnitId } = await resolveActiveUnit(auth.ctx.membership)
  const data = await loadTeamSnapshot(auth.ctx.membership.orgId, auth.session.uid, activeUnitId)
  return { ok: true, data }
}

export type RolesSectionData = RolesSnapshot

export async function loadRolesSection(): Promise<SettingsLoadResult<RolesSectionData>> {
  const auth = await requireMemberContext()
  if (!auth.ok) return auth
  if (!auth.ctx.membership.permissions.canManageOperators)
    return { ok: false, redirectTo: '/agenda' }

  track('settings_section_viewed', {
    org_id: auth.ctx.membership.orgId,
    user_id: auth.session.uid,
    section: 'roles',
  })

  const data = await loadRolesSnapshot(auth.ctx.membership.orgId, auth.session.uid)
  return { ok: true, data }
}

async function requireMemberContext() {
  if (!isSupabaseConfigured()) return { ok: false as const, redirectTo: '/' }
  const session = await getSessionUser()
  if (!session) return { ok: false as const, redirectTo: '/login' }
  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) return { ok: false as const, redirectTo: '/onboarding' }
  return { ok: true as const, session, ctx }
}

export type PrivacySectionData = {
  establishments: LinkedEstablishment[]
}

export async function loadPrivacySection(): Promise<SettingsLoadResult<PrivacySectionData>> {
  const auth = await requireMemberContext()
  if (!auth.ok) return auth

  track('settings_section_viewed', {
    org_id: auth.ctx.membership.orgId,
    user_id: auth.session.uid,
    section: 'privacy',
  })

  const establishments = await listMyCustomerEstablishments(auth.session.uid)
  return { ok: true, data: { establishments } }
}

export type NotificationsSectionData = {
  templates: MessageTemplate[]
  canManage: boolean
}

export async function loadNotificationsSection(): Promise<
  SettingsLoadResult<NotificationsSectionData>
> {
  const auth = await requireMemberContext()
  if (!auth.ok) return auth

  track('settings_section_viewed', {
    org_id: auth.ctx.membership.orgId,
    user_id: auth.session.uid,
    section: 'notifications',
  })

  const canManage = auth.ctx.membership.permissions.canManageOperators
  const templates = await listMessageTemplates(auth.ctx.membership.orgId)
  return { ok: true, data: { templates, canManage } }
}

export type BillingSectionData = {
  tier: Tier
  status: string
  billingCycle: BillingCycle | null
  unitQuantity: number
  unitCount: number
  billableUnitCount: number
  orgName: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  hasStripeCustomer: boolean
  canManageBilling: boolean
  paymentMethod: PaymentMethodSummary | null
  invoices: InvoiceSummary[]
  billingPaused: boolean
}

export async function loadBillingSection(): Promise<SettingsLoadResult<BillingSectionData>> {
  const auth = await requireMemberContext()
  if (!auth.ok) return auth
  const { ctx, session } = auth
  if (!ctx.membership.permissions.canManageBilling) {
    return { ok: false, redirectTo: '/agenda' }
  }

  track('settings_section_viewed', {
    org_id: ctx.membership.orgId,
    user_id: session.uid,
    section: 'billing',
  })

  const [billing, units, billableUnitCount, org] = await Promise.all([
    getOrgBilling(ctx.membership.orgId),
    listUnitsForOrg(ctx.membership.orgId),
    countBillableUnits(ctx.membership.orgId),
    getOrg(ctx.membership.orgId),
  ])

  const [paymentMethod, invoices] = billing.stripeCustomerId
    ? await Promise.all([
        getDefaultPaymentMethod(billing.stripeCustomerId),
        listRecentInvoices(billing.stripeCustomerId),
      ])
    : [null, []]

  return {
    ok: true,
    data: {
      tier: billing.tier,
      status: billing.status,
      billingCycle: billing.billingCycle,
      unitQuantity: billing.unitQuantity,
      unitCount: units.length,
      billableUnitCount,
      orgName: org?.name ?? null,
      currentPeriodEnd: billing.currentPeriodEnd,
      cancelAtPeriodEnd: billing.cancelAtPeriodEnd,
      hasStripeCustomer: billing.stripeCustomerId !== null,
      canManageBilling: hasMembershipCapability(ctx.membership, 'canManageBilling'),
      paymentMethod,
      invoices,
      billingPaused: !isBillingEnabled(),
    },
  }
}
