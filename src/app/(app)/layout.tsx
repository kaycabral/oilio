import { AppShell } from '@/components/app-shell'
import { GateRedirect } from '@/components/gate-redirect'
import { unitBillingBadge } from '@/domain/billing/unit-plan'
import { PaymentDueBanner } from '@/features/billing/ui/PaymentDueBanner'
import { UpgradeDialogProvider } from '@/features/billing/ui/UpgradeDialog'
import { getSessionUser } from '@/shared/auth/session'
import { listReachedFreeQuotas, loadFreeLimits } from '@/shared/billing/free-quota'
import { listLinkedOrgIds } from '@/shared/identity/org-links'
import { needsUnitSelection, resolveActiveUnit } from '@/shared/org/active-unit'
import { FREE_UNIT_PLAN, listUnitPlans } from '@/shared/org/billing-read'
import {
  getActiveOrgContext,
  hasMembershipCapability,
  listAccessibleOrgs,
} from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { OrgProvider } from '@/shared/org/org-context'
import { listOrgFeatures } from '@/shared/org/org-features'
import { isSupabaseConfigured } from '@cbrl/supabase'
import type { Metadata } from 'next'
import { connection } from 'next/server'
import { Suspense } from 'react'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <SignedInApp>{children}</SignedInApp>
    </Suspense>
  )
}

async function SignedInApp({ children }: { children: React.ReactNode }) {
  await connection()
  if (!isSupabaseConfigured()) return <GateRedirect to="/" />

  const session = await getSessionUser()
  if (!session) return <GateRedirect to="/login" />

  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) {
    const linkedOrgIds = await listLinkedOrgIds(session.uid)
    return <GateRedirect to={linkedOrgIds.length > 0 ? '/me/appointments' : '/onboarding'} />
  }

  if (!ctx.user.completionCompleted) return <GateRedirect to="/onboarding/profile" />

  const org = await getOrg(ctx.membership.orgId)
  if (!org) return <GateRedirect to="/onboarding" />

  if (await needsUnitSelection(ctx.membership)) return <GateRedirect to="/select-unit" />

  const { units, activeUnitId } = await resolveActiveUnit(ctx.membership)

  const orgs = await listAccessibleOrgs(session.uid)
  const unitLocked = units.length < 2

  const unitPlans = await listUnitPlans(ctx.membership.orgId)
  const { tier, standing } =
    unitPlans.find((entry) => entry.unitId === activeUnitId)?.plan ?? FREE_UNIT_PLAN
  const unitBilling = Object.fromEntries(
    unitPlans.map((entry) => [entry.unitId, unitBillingBadge(entry.plan)]),
  )

  return (
    <OrgProvider
      value={{
        user: ctx.user,
        org,
        membership: ctx.membership,
        tier,
        features: await listOrgFeatures(ctx.membership.orgId),
        orgs,
        units,
        unitBilling,
        reachedQuotas:
          tier === 'free' ? await listReachedFreeQuotas(ctx.membership.orgId, activeUnitId) : [],
        freeLimits: await loadFreeLimits(),
        activeUnitId,
        unitLocked,
      }}
    >
      <UpgradeDialogProvider>
        <AppShell
          user={{
            name: ctx.user.displayName,
            secondary: ctx.user.email,
            avatarUrl: ctx.user.avatarUrl,
          }}
          banner={
            standing.phase !== 'ok' && standing.restrictsAt && activeUnitId ? (
              <PaymentDueBanner
                orgId={ctx.membership.orgId}
                unitId={activeUnitId}
                phase={standing.phase}
                restrictsAt={standing.restrictsAt}
                daysLeft={standing.daysLeft}
                canPay={hasMembershipCapability(ctx.membership, 'canManageBilling')}
              />
            ) : null
          }
        >
          {children}
        </AppShell>
      </UpgradeDialogProvider>
    </OrgProvider>
  )
}
