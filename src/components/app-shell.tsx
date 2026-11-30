'use client'

import { UserMenu } from '@/components/user-menu'
import { unitUsesAgenda } from '@/domain'
import { NotificationBell } from '@/features/notifications/ui/NotificationBell'
import { SettingsModal, settingsHash } from '@/features/settings/ui/SettingsModal'
import { isFeatureEnabled } from '@/shared/flags'
import { useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import { AppShell as BaseAppShell, SidebarMenuButton } from '@cbrl/design'
import { ChevronsUpDown } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { getNavSections } from './nav-items'
import {
  OrgAvatar,
  OrgMenuProvider,
  OrgUnitMenuItems,
  useOrgUnitContext,
} from './org-unit-menu-items'

const SETTINGS_ENTRY_HASH = settingsHash('account')

export function AppShell({
  user,
  children,
}: {
  user: { name: string | null; secondary: string | null; avatarUrl: string | null }
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const { membership, units, tier } = useOrg()
  const usesAgenda = units.some((u) => unitUsesAgenda(u))
  const sections = getNavSections(membership, { usesAgenda }, tier)
  useSettingsShortcut()

  return (
    <OrgMenuProvider>
      <BaseAppShell
        sections={sections}
        pathname={pathname}
        renderNavLink={(item, { onNavigate, children: content }) => (
          <Link href={toRoute(item.href)} onClick={onNavigate}>
            {content}
          </Link>
        )}
        headerEnd={isFeatureEnabled('notifications') ? <NotificationBell /> : null}
        footer={
          <SidebarUserMenu name={user.name} secondary={user.secondary} avatarUrl={user.avatarUrl} />
        }
        // Phones: the round initials open the settings straight away (Claude app).
        mobileAccount={{
          name: user.name,
          secondary: user.secondary,
          avatarUrl: user.avatarUrl,
          label: 'Configurações',
          onOpen: () => {
            window.location.hash = SETTINGS_ENTRY_HASH
          },
        }}
        account={
          <UserMenu
            name={user.name}
            secondary={user.secondary}
            avatarUrl={user.avatarUrl}
            settings={{ hash: SETTINGS_ENTRY_HASH, label: 'Configurações' }}
            context={<OrgUnitMenuItems />}
            align="end"
          />
        }
      >
        {children}
        <SettingsModal />
      </BaseAppShell>
    </OrgMenuProvider>
  )
}

function SidebarUserMenu({
  name,
  secondary,
  avatarUrl,
}: {
  name: string | null
  secondary: string | null
  avatarUrl: string | null
}) {
  const { orgId, orgName, unitLabel } = useOrgUnitContext()
  return (
    <UserMenu
      name={name}
      secondary={secondary}
      avatarUrl={avatarUrl}
      settings={{ hash: SETTINGS_ENTRY_HASH, label: 'Configurações' }}
      context={<OrgUnitMenuItems />}
      align="start"
      trigger={
        <SidebarMenuButton
          size="lg"
          aria-label="Conta"
          className="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
        >
          <OrgAvatar orgId={orgId} name={orgName} />
          <div className="flex min-w-0 flex-1 flex-col text-left">
            <span className="truncate text-sm font-medium">{orgName}</span>
            <span className="text-muted-foreground truncate text-xs">{unitLabel}</span>
          </div>
          <ChevronsUpDown aria-hidden="true" className="text-muted-foreground ml-auto" />
        </SidebarMenuButton>
      }
    />
  )
}

function useSettingsShortcut() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === ',' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        window.location.hash = SETTINGS_ENTRY_HASH
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
