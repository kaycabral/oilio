'use client'

import { AppModeSwitch, isPosPath, POS_PATH, useRememberManagePath } from '@/components/mode-switch'
import { RouteSkeleton } from '@/components/skeletons/page-skeletons'
import { UserMenu } from '@/components/user-menu'
import { unitUsesAgenda } from '@/domain'
import { NotificationBell } from '@/features/notifications/ui/NotificationBell'
import { GlobalSearch } from '@/features/search/ui/GlobalSearch'
import { openSettings } from '@/features/settings/ui/open-settings'
import { settingsHash, SettingsModal } from '@/features/settings/ui/SettingsModal'
import { isFeatureEnabled } from '@/shared/flags'
import { useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import {
  AppShell as BaseAppShell,
  InstallApp,
  NewVersionNotice,
  SidebarMenuButton,
  TooltipProvider,
  useCommandShortcut,
  useIsMobile,
  useSidebar,
  type NavSection,
} from '@cbrl/design'
import { ChevronsUpDown, ScanBarcode } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { getNavSections, getSearchShortcuts, type NavOrgSignals } from './nav-items'
import { useNavRowActions } from './nav-row-actions'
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
  const { membership, units, tier, switching, features } = useOrg()
  const signals = {
    usesAgenda: units.some((u) => unitUsesAgenda(u)),
    inboundNfe: features?.includes('inbound_nfe') ?? false,
  }
  const checkoutMode = membership.permissions.canCharge
  const isMobile = useIsMobile()
  const baseSections = getNavSections(membership, signals, tier)
  const sections = checkoutMode && isMobile ? withPosRoute(baseSections) : baseSections
  const homeHref = sections[0]?.items[0]?.href ?? '/start'
  const shortcuts = getSearchShortcuts(membership, signals, tier)
  const [searchOpen, setSearchOpen] = useCommandShortcut()
  useSettingsShortcut()
  useRememberManagePath()

  if (checkoutMode && isPosPath(pathname)) {
    return (
      <TooltipProvider>
        <div className="bg-background text-foreground h-dvh overflow-hidden">
          {switching ? <RouteSkeleton pathname={pathname} /> : children}
          <SettingsModal />
          <NewVersionNotice
            version={process.env.NEXT_PUBLIC_APP_VERSION}
            title="Nova versão do Oilio disponível"
          />
        </div>
      </TooltipProvider>
    )
  }

  return (
    <OrgMenuProvider>
      <ShellCreateHost>
        <ManageShell
          sections={sections}
          signals={signals}
          pathname={pathname}
          renderNavLink={(item, { onNavigate, children: content }) => (
            <Link href={toRoute(item.href)} onClick={onNavigate}>
              {content}
            </Link>
          )}
          notice={banner}
          appName={{ label: 'Oilio', href: homeHref }}
          search={{ label: 'Procurar', shortcut: 'Ctrl+K', onSelect: () => setSearchOpen(true) }}
          modeSwitch={checkoutMode && !isMobile ? <AppModeSwitch /> : null}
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
          <NewVersionNotice
            version={process.env.NEXT_PUBLIC_APP_VERSION}
            title="Nova versão do Oilio disponível"
          />
          <GlobalSearch
            open={searchOpen}
            onOpenChange={setSearchOpen}
            sections={sections}
            shortcuts={shortcuts}
          />
          <InstallApp appName="Oilio" storageKey="oilio:install-app:snoozed-until" />
        </ManageShell>
      </ShellCreateHost>
    </OrgMenuProvider>
  )
}

/** @remarks Inside `ShellCreateHost`, whose dialogs the rows' "+" opens. */
function ManageShell({
  sections,
  signals,
  ...props
}: React.ComponentProps<typeof BaseAppShell> & { signals: NavOrgSignals }) {
  return <BaseAppShell sections={useNavRowActions(sections, signals)} {...props} />
}

const POS_NAV_ITEM = { href: POS_PATH, label: 'Caixa', icon: ScanBarcode, match: 'prefix' } as const

/**
 * @remarks On phones the "Gestão | Caixa" toggle becomes a drawer route, right
 * after Vendas — the way the Claude app lists Code among its routes on iOS.
 */
function withPosRoute(sections: NavSection[]): NavSection[] {
  return sections.map((section) => {
    const at = section.items.findIndex((item) => item.href.startsWith('/orders'))
    if (at === -1) return section
    const items = [...section.items]
    items.splice(at + 1, 0, POS_NAV_ITEM)
    return { ...section, items }
  })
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
