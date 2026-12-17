import type { DifalRate } from '@/domain'
import { loadDifalRates } from '@/features/fiscal/adapters/load-nfe'
import { getSessionUser } from '@/shared/auth/session'
import { getActiveOrgContext } from '@/shared/org/membership'
import { redirect } from 'next/navigation'
import 'server-only'

export type FiscalRegistry = {
  difalRates: DifalRate[]
  canManage: boolean
}

export async function loadFiscalRegistry(): Promise<FiscalRegistry> {
  const session = await getSessionUser()
  if (!session) redirect('/login')
  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) redirect('/onboarding')
  if (!ctx.membership.permissions.canCharge) redirect('/agenda')

  const orgId = ctx.membership.orgId
  const difalRates = await loadDifalRates(orgId)
  return { difalRates, canManage: ctx.membership.permissions.canManageOperators }
}
