'use client'

import { AppModeSwitch, isPosPath, useRememberManagePath } from '@/components/mode-switch'
import { RouteSkeleton } from '@/components/skeletons/page-skeletons'
import { UserMenu } from '@/components/user-menu'
import { unitUsesAgenda } from '@/domain'
import { NotificationBell } from '@/features/notifications/ui/NotificationBell'
import { GlobalSearch } from '@/features/search/ui/GlobalSearch'
import { openSettings } from '@/features/settings/ui/open-settings'
import { settingsHash, SettingsModal } from '@/features/settings/ui/SettingsModal'
import { useNewVersionNotice } from '@/hooks/use-new-version-notice'
import { isFeatureEnabled } from '@/shared/flags'
import { useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import {
  AppShell as BaseAppShell,
  InstallApp,
  SidebarMenuButton,
  TooltipProvider,
  useCommandShortcut,
  useSidebar,
} from '@cbrl/design'
import { ChevronsUpDown } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { getNavSections, getSearchShortcuts, navRowExtra } from './nav-items'
import { NavRowExtras } from './nav-row-extras'
import {
  OrgAvatar,
  OrgDueStatus,
  OrgMenuProvider,
  OrgUnitMenuItems,
  UnitPlanStatus,
  useOrgUnitContext,
} from './org-unit-menu-items'
import { ShellCreateHost } from './shell-create-host'

const SETTINGS_ENTRY_HASH = settingsHash('account')

export function AppShell({
  user,
  banner,
  children,
}: {
  user: { name: string | null; secondary: string | null; avatarUrl: string | null }
  banner?: React.ReactNode
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const { membership, units, tier, switching } = useOrg()
  const usesAgenda = units.some((u) => unitUsesAgenda(u))
  const sections = getNavSections(membership, { usesAgenda }, tier)
  const homeHref = sections[0]?.items[0]?.href ?? '/start'
  const shortcuts = getSearchShortcuts(membership, { usesAgenda }, tier)
  const [searchOpen, setSearchOpen] = useCommandShortcut()
  useSettingsShortcut()
  useNewVersionNotice()
  useRememberManagePath()
  const checkoutMode = isFeatureEnabled('pos') && membership.permissions.canCharge

  if (checkoutMode && isPosPath(pathname)) {
    return (
      <TooltipProvider>
        <div className="bg-background text-foreground h-dvh overflow-hidden">
          {switching ? <RouteSkeleton pathname={pathname} /> : children}
          <SettingsModal />
        </div>
      </TooltipProvider>
    )
  }

  return (
    <OrgMenuProvider>
      <ShellCreateHost>
        <BaseAppShell
          sections={sections}
          pathname={pathname}
          renderNavLink={(item, { onNavigate, children: content }) => (
            <Link
              href={toRoute(item.href)}
              onClick={onNavigate}
              aria-label={item.label}
              className="group/nav-row"
            >
              {content}
              <NavRowExtras extra={navRowExtra(item)} />
            </Link>
          )}
          notice={banner}
          appName={{ label: 'Oilio', href: homeHref }}
          search={{ label: 'Procurar', shortcut: 'Ctrl+K', onSelect: () => setSearchOpen(true) }}
          modeSwitch={checkoutMode ? <AppModeSwitch /> : null}
          headerEnd={isFeatureEnabled('notifications') ? <NotificationBell /> : null}
          footer={
            <SidebarUserMenu
              name={user.name}
              secondary={user.secondary}
              avatarUrl={user.avatarUrl}
            />
          }
          drawerFooter={<DrawerAccountButton />}
        >
          {switching ? <RouteSkeleton pathname={pathname} /> : children}
          <SettingsModal />
          <GlobalSearch
            open={searchOpen}
            onOpenChange={setSearchOpen}
            sections={sections}
            shortcuts={shortcuts}
          />
          <InstallApp appName="Oilio" storageKey="oilio:install-app:snoozed-until" />
        </BaseAppShell>
      </ShellCreateHost>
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
        <SidebarMenuButton size="lg" aria-label="Conta">
          <OrgAvatar orgId={orgId} name={orgName} />
          <div className="flex min-w-0 flex-1 flex-col text-left">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="text-ui truncate font-medium">{orgName}</span>
              <OrgDueStatus />
            </span>
            <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <span className="truncate">{unitLabel}</span>
              <UnitPlanStatus />
            </span>
          </div>
          <ChevronsUpDown aria-hidden="true" className="text-muted-foreground ml-auto" />
        </SidebarMenuButton>
      }
    />
  )
}

function DrawerAccountButton() {
  const { orgId, orgName, unitLabel } = useOrgUnitContext()
  const { setOpenMobile } = useSidebar()
  return (
    <button
      type="button"
      aria-label={`Configurações — ${orgName}, ${unitLabel}`}
      className="active:bg-muted flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl p-1.5 text-left"
      onClick={() => {
        setOpenMobile(false)
        openSettings('account')
      }}
    >
      <OrgAvatar orgId={orgId} name={orgName} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="text-ui truncate font-medium">{orgName}</span>
          <OrgDueStatus />
        </span>
        <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <span className="truncate">{unitLabel}</span>
          <UnitPlanStatus />
        </span>
      </span>
    </button>
  )
}

function useSettingsShortcut() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === ',' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        openSettings('account')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
