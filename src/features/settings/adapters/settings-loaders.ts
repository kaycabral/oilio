'use server'

import type { MessageTemplate } from '@/domain'
import { operatesCrossUnit, orgOffersPlans } from '@/domain'
import { loadUnitBillingView, type UnitBillingView } from '@/features/billing/adapters/load-billing'
import {
  loadOrganizationsData,
  type OrganizationsData,
} from '@/features/company/adapters/load-organizations'
import {
  listAppliedImports,
  type AppliedImport,
} from '@/features/data-import/adapters/list-applied-imports'
import { loadOpenImport, type OpenImport } from '@/features/data-import/adapters/open-import'
import {
  loadFiscalSettings,
  type FiscalSettingsData,
} from '@/features/fiscal/adapters/load-fiscal-settings'
import { listMessageTemplates } from '@/features/notifications/adapters/message-templates'
import { loadRolesSnapshot, type RolesSnapshot } from '@/features/roles/adapters/load-roles'
import { loadTeamSnapshot, type TeamSnapshot } from '@/features/team/adapters/load-team'
import { getSessionUser } from '@/shared/auth/session'
import type { LinkedEstablishment } from '@/shared/identity/org-links'
import { listMyCustomerEstablishments } from '@/shared/identity/org-links'
import { track } from '@/shared/lib/track'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getActiveOrgContext } from '@/shared/org/membership'
import { listUnitsForOrg } from '@/shared/org/unit-read'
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

export type TeamSectionData = { team: TeamSnapshot; roles: RolesSnapshot }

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

  const { orgId } = auth.ctx.membership
  const { activeUnitId } = await resolveActiveUnit(auth.ctx.membership)
  const [team, roles] = await Promise.all([
    loadTeamSnapshot(orgId, auth.session.uid, activeUnitId),
    loadRolesSnapshot(orgId, auth.session.uid),
  ])
  return { ok: true, data: { team, roles } }
}

export type FiscalSectionData = FiscalSettingsData

export async function loadFiscalSection(): Promise<SettingsLoadResult<FiscalSectionData>> {
  const auth = await requireMemberContext()
  if (!auth.ok) return auth
  if (!operatesCrossUnit(auth.ctx.membership)) return { ok: false, redirectTo: '/agenda' }

  track('settings_section_viewed', {
    org_id: auth.ctx.membership.orgId,
    user_id: auth.session.uid,
    section: 'fiscal',
  })

  const { activeUnitId } = await resolveActiveUnit(auth.ctx.membership)
  const data = await loadFiscalSettings(auth.ctx.membership, activeUnitId)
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
  const orgId = auth.ctx.membership.orgId
  const [all, units] = await Promise.all([listMessageTemplates(orgId), listUnitsForOrg(orgId)])
  const templates = orgOffersPlans(units)
    ? all
    : all.filter((t) => !t.type.startsWith('subscription_'))
  return { ok: true, data: { templates, canManage } }
}

export type ImportSectionData = {
  history: AppliedImport[]
  open: OpenImport | null
}

export async function loadImportSection(): Promise<SettingsLoadResult<ImportSectionData>> {
  const auth = await requireMemberContext()
  if (!auth.ok) return auth
  if (auth.ctx.membership.accessKind !== 'owner') return { ok: false, redirectTo: '/agenda' }

  track('settings_section_viewed', {
    org_id: auth.ctx.membership.orgId,
    user_id: auth.session.uid,
    section: 'import',
  })

  const orgId = auth.ctx.membership.orgId
  const [history, open] = await Promise.all([listAppliedImports(orgId), loadOpenImport(orgId)])
  return { ok: true, data: { history, open } }
}

export type BillingSectionData = UnitBillingView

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

  return { ok: true, data: await loadUnitBillingView(ctx.membership) }
}
