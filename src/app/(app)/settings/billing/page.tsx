import { loadUnitBillingView } from '@/features/billing/adapters/load-billing'
import { BillingPanel } from '@/features/billing/ui/BillingPanel'
import { settingsSectionMeta } from '@/features/settings/core/settings-sections'
import { track } from '@/shared/lib/track'
import { requireCapabilityPage } from '@/shared/org/membership'
import { SettingsSection } from '@cbrl/design'
import { connection } from 'next/server'

export default async function BillingPage() {
  await connection()
  const ctx = await requireCapabilityPage('canManageBilling')

  track('settings_section_viewed', {
    org_id: ctx.membership.orgId,
    user_id: ctx.session.uid,
    section: 'billing',
  })

  const view = await loadUnitBillingView(ctx.membership)
  const meta = settingsSectionMeta('billing')
  return (
    <SettingsSection title={meta.label} description={meta.description}>
      <BillingPanel {...view} />
    </SettingsSection>
  )
}
