import type { DifalRate, FiscalRecipient } from '@/domain'
import { loadDifalRates, loadFiscalRecipients } from '@/features/fiscal/adapters/load-nfe'
import { getSessionUser } from '@/shared/auth/session'
import { getActiveOrgContext } from '@/shared/org/membership'
import { redirect } from 'next/navigation'
import 'server-only'

export type FiscalRegistry = {
  recipients: FiscalRecipient[]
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
  const [recipients, difalRates] = await Promise.all([
    loadFiscalRecipients(orgId),
    loadDifalRates(orgId),
  ])
  return { recipients, difalRates, canManage: ctx.membership.permissions.canManageOperators }
}
