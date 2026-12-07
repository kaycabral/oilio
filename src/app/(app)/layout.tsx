import { AppShell } from '@/components/app-shell'
import { GateRedirect } from '@/components/gate-redirect'
import { billingStanding, effectiveTier } from '@/domain/billing/standing'
import { PaymentDueBanner } from '@/features/billing/ui/PaymentDueBanner'
import { getSessionUser } from '@/shared/auth/session'
import { listLinkedOrgIds } from '@/shared/identity/org-links'
import { needsUnitSelection, resolveActiveUnit } from '@/shared/org/active-unit'
import { getOrgBilling } from '@/shared/org/billing-read'
import {
  getActiveOrgContext,
  hasMembershipCapability,
  listAccessibleOrgs,
} from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { OrgProvider } from '@/shared/org/org-context'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { connection } from 'next/server'
import { Suspense } from 'react'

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

  const billing = await getOrgBilling(ctx.membership.orgId)
  const standing = billingStanding(billing.paymentDueSince, new Date())
  const tier = effectiveTier(billing.tier, standing)

  return (
    <OrgProvider
      value={{
        user: ctx.user,
        org,
        membership: ctx.membership,
        tier,
        orgs,
        units,
        activeUnitId,
        unitLocked,
      }}
    >
      <AppShell
        user={{
          name: ctx.user.displayName,
          secondary: ctx.user.email,
          avatarUrl: ctx.user.avatarUrl,
        }}
        banner={
          standing.phase !== 'ok' && standing.restrictsAt ? (
            <PaymentDueBanner
              orgId={ctx.membership.orgId}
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
    </OrgProvider>
  )
}
