import { settingsSectionMeta } from '@/features/settings/core/settings-sections'
import { PrivacyPanel } from '@/features/settings/ui/section-panels'
import { getSessionUser } from '@/shared/auth/session'
import { listMyCustomerEstablishments } from '@/shared/identity/org-links'
import { track } from '@/shared/lib/track'
import { getActiveOrgContext } from '@/shared/org/membership'
import { SettingsSection } from '@cbrl/design'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export default async function PrivacySettingsPage() {
  await connection()
  if (!isSupabaseConfigured()) redirect('/')

  const session = await getSessionUser()
  if (!session) redirect('/login')

  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) redirect('/onboarding')

  track('settings_section_viewed', {
    org_id: ctx.membership.orgId,
    user_id: session.uid,
    section: 'privacy',
  })

  const establishments = await listMyCustomerEstablishments(session.uid)

  const meta = settingsSectionMeta('privacy')
  return (
    <SettingsSection title={meta.label} description={meta.description}>
      <PrivacyPanel data={{ establishments }} />
    </SettingsSection>
  )
}
