'use client'

import { UnitDueDot, useOrgMenuActions, useOrgUnitContext } from '@/components/org-unit-menu-items'
import { OrgUnitSettings } from '@/components/org-unit-settings'
import { operatesCrossUnit } from '@/domain'
import { useUpgradeCheckout } from '@/features/billing/ui/use-upgrade-checkout'
import {
  loadBillingSection,
  loadImportSection,
  loadNotificationsSection,
  loadOrganizationsSection,
  loadPrivacySection,
  loadRolesSection,
  loadTeamSection,
  type BillingSectionData,
  type ImportSectionData,
  type NotificationsSectionData,
  type OrganizationsSectionData,
  type PrivacySectionData,
  type RolesSectionData,
  type TeamSectionData,
} from '@/features/settings/adapters/settings-loaders'
import {
  SETTINGS_HASH_PREFIX,
  settingsHash,
  visibleSettingsSections,
  type SettingsModalKey,
  type SettingsSectionKey,
} from '@/features/settings/core/settings-sections'
import { AccountProfile } from '@/features/settings/ui/AccountProfile'
import {
  BillingPanelSection,
  ImportPanel,
  NotificationsPanel,
  OrganizationsPanel,
  PrivacyPanel,
  RolesPanel,
  TeamPanel,
} from '@/features/settings/ui/section-panels'
import { SettingsModalProvider } from '@/features/settings/ui/settings-modal-context'
import { UnitsSettings } from '@/features/units/ui/UnitsSettings'
import { signOutToLogin } from '@/shared/auth/sign-out'
import { isFeatureEnabled } from '@/shared/flags'
import { useCapability, useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import {
  PullToRefresh,
  SettingsDialog,
  SettingsGroup,
  SettingsItem,
  Skeleton,
  ThemeSetting,
  useHashSection,
  useIsMobile,
  type SettingsDialogSection,
} from '@cbrl/design'
import {
  Bell,
  Building2,
  CircleUser,
  CreditCard,
  Import,
  KeyRound,
  Palette,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

const HASH_SECTION_PREFIX = SETTINGS_HASH_PREFIX.slice(1, -1)

export { settingsHash }

const ACCOUNT_SECTION: SettingsDialogSection<SettingsModalKey> = {
  key: 'account',
  label: 'Conta',
  mobileLabel: 'Perfil',
  icon: CircleUser,
  group: 'account',
  keywords: [
    'perfil',
    'foto',
    'nome',
    'e-mail',
    'celular',
    'telefone',
    'nascimento',
    'dados pessoais',
  ],
}

const APPEARANCE_SECTION: SettingsDialogSection<SettingsModalKey> = {
  key: 'appearance',
  label: 'Aparência',
  icon: Palette,
  group: 'appearance',
  keywords: ['tema', 'claro', 'escuro', 'modo escuro', 'sistema'],
}

const SECTION_ICONS: Record<SettingsSectionKey, SettingsDialogSection['icon']> = {
  billing: CreditCard,
  notifications: Bell,
  privacy: ShieldCheck,
  organizations: Building2,
  team: Users,
  roles: KeyRound,
  import: Import,
}

type LoadedSection =
  | { section: 'privacy'; data: PrivacySectionData }
  | { section: 'billing'; data: BillingSectionData }
  | { section: 'notifications'; data: NotificationsSectionData }
  | { section: 'organizations'; data: OrganizationsSectionData }
  | { section: 'team'; data: TeamSectionData }
  | { section: 'roles'; data: RolesSectionData }
  | { section: 'import'; data: ImportSectionData }

type LoadOutcome = { ok: true; loaded: LoadedSection } | { ok: false; redirectTo: string }

function isLoadedSection(key: SettingsModalKey): key is SettingsSectionKey {
  return key !== 'account' && key !== 'appearance' && key !== 'units' && key !== 'context'
}

async function loadSection(target: SettingsSectionKey): Promise<LoadOutcome> {
  switch (target) {
    case 'privacy': {
      const r = await loadPrivacySection()
      return r.ok ? { ok: true, loaded: { section: 'privacy', data: r.data } } : r
    }
    case 'billing': {
      const r = await loadBillingSection()
      return r.ok ? { ok: true, loaded: { section: 'billing', data: r.data } } : r
    }
    case 'organizations': {
      const r = await loadOrganizationsSection()
      return r.ok ? { ok: true, loaded: { section: 'organizations', data: r.data } } : r
    }
    case 'team': {
      const r = await loadTeamSection()
      return r.ok ? { ok: true, loaded: { section: 'team', data: r.data } } : r
    }
    case 'roles': {
      const r = await loadRolesSection()
      return r.ok ? { ok: true, loaded: { section: 'roles', data: r.data } } : r
    }
    case 'notifications': {
      const r = await loadNotificationsSection()
      return r.ok ? { ok: true, loaded: { section: 'notifications', data: r.data } } : r
    }
    case 'import': {
      const r = await loadImportSection()
      return r.ok ? { ok: true, loaded: { section: 'import', data: r.data } } : r
    }
  }
}

function SectionPanel({ loaded }: { loaded: LoadedSection }) {
  switch (loaded.section) {
    case 'privacy':
      return <PrivacyPanel data={loaded.data} />
    case 'notifications':
      return <NotificationsPanel data={loaded.data} />
    case 'billing':
      return <BillingPanelSection data={loaded.data} />
    case 'organizations':
      return <OrganizationsPanel data={loaded.data} />
    case 'team':
      return <TeamPanel data={loaded.data} />
    case 'roles':
      return <RolesPanel data={loaded.data} />
    case 'import':
      return <ImportPanel data={loaded.data} />
  }
}

export function SettingsModal() {
  const router = useRouter()
  const orgContext = useOrg()
  const { membership, user } = orgContext
  const units = useUnits()
  const isMobile = useIsMobile()
  const { orgId, orgName, unitLabel, otherUnitDue } = useOrgUnitContext()
  const sections = useMemo<SettingsDialogSection<SettingsModalKey>[]>(() => {
    const app: SettingsDialogSection<SettingsModalKey>[] = visibleSettingsSections(membership, {
      notifications: isFeatureEnabled('notifications'),
    }).map((s) => ({
      key: s.key,
      label: s.label,
      icon: SECTION_ICONS[s.key],
      group: BUSINESS_KEYS.has(s.key) ? 'business' : 'oilio',
      keywords: s.keywords,
    }))
    if (units.visible) {
      const at = app.findIndex((s) => s.key === 'organizations') + 1
      app.splice(at, 0, UNITS_SECTION)
    }
    const business = app.filter((s) => s.group === 'business')
    const rest = app.filter((s) => s.group !== 'business')
    const head = isMobile ? [CONTEXT_SECTION, ACCOUNT_SECTION] : [ACCOUNT_SECTION]
    return [...head, APPEARANCE_SECTION, ...business, ...rest]
  }, [membership, units.visible, isMobile])
  const visibleKeys = useMemo(() => sections.map((s) => s.key), [sections])
  const { section, open, close } = useHashSection<SettingsModalKey>(
    HASH_SECTION_PREFIX,
    visibleKeys,
  )

  const pathname = usePathname()
  const lastPathname = useRef(pathname)
  useEffect(() => {
    if (lastPathname.current === pathname) return
    lastPathname.current = pathname
    const timer = setTimeout(() => {
      const { hash } = window.location
      const target = visibleKeys.find((key) => hash === `${SETTINGS_HASH_PREFIX}${key}`)
      if (target) open(target)
      else close()
    }, 0)
    return () => clearTimeout(timer)
  }, [pathname, close, open, visibleKeys])

  const [loaded, setLoaded] = useState<LoadedSection | null>(null)
  const requestId = useRef(0)

  const load = useCallback(
    async (target: SettingsSectionKey) => {
      const id = ++requestId.current
      const result = await loadSection(target)
      if (id !== requestId.current) return
      if (!result.ok) {
        close()
        router.push(toRoute(result.redirectTo))
        return
      }
      setLoaded(result.loaded)
    },
    [router, close],
  )

  useEffect(() => {
    if (!section || !isLoadedSection(section)) {
      setLoaded(null)
      requestId.current++
      return
    }
    void load(section)
  }, [section, load, orgContext])

  const reload = useCallback(async () => {
    if (section && isLoadedSection(section)) await load(section)
  }, [section, load])

  useEffect(() => {
    if (!section || !isLoadedSection(section)) return
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refreshWhenVisible)
    return () => {
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refreshWhenVisible)
    }
  }, [section, reload])

  function onOpenChange(next: boolean) {
    if (!next) close()
  }

  if (!section) return null

  return (
    <SettingsDialog
      open
      onOpenChange={onOpenChange}
      sections={sections}
      value={section}
      onValueChange={open}
      groupLabels={{ account: 'Conta', business: 'Negócio', oilio: 'App' }}
      appearance="appearance"
      account={{ name: user.displayName, secondary: user.email, avatarUrl: user.avatarUrl }}
      context={{
        name: orgName,
        secondary: unitLabel,
        shape: 'square',
        colorSeed: orgId,
        status: otherUnitDue ? <UnitDueDot /> : undefined,
        section: 'context',
      }}
      signOut={{
        onSelect: () => {
          void signOutToLogin()
        },
      }}
    >
      {section === 'account' ? (
        <AccountProfile
          birthDateRequired={false}
          account={{ name: user.displayName, email: user.email, avatarUrl: user.avatarUrl }}
          defaults={{
            name: user.displayName ?? '',
            mobile: user.mobile ?? '',
            birthDate: user.birthDate ?? '',
          }}
        />
      ) : null}
      {section === 'appearance' ? <AppearanceSettings /> : null}
      {section === 'context' ? <OrgUnitSettings onSwitched={close} /> : null}
      {section === 'units' ? (
        <UnitsSettings
          units={units.list}
          manage={units.manage}
          onCreate={units.create}
          billing={membership.permissions.canManageBilling ? orgContext.unitBilling : undefined}
        />
      ) : null}
      {isLoadedSection(section) ? (
        <AppSection section={section} loaded={loaded} reload={reload} />
      ) : null}
    </SettingsDialog>
  )
}

const CONTEXT_SECTION: SettingsDialogSection<SettingsModalKey> = {
  key: 'context',
  label: 'Negócio e unidade',
  icon: Store,
  group: 'account',
  homeHidden: true,
  keywords: ['negócio', 'unidade', 'trocar', 'filial', 'loja', 'empresa'],
}

const BUSINESS_KEYS: ReadonlySet<SettingsModalKey> = new Set(['organizations', 'roles', 'import'])

const UNITS_SECTION: SettingsDialogSection<SettingsModalKey> = {
  key: 'units',
  label: 'Unidades',
  icon: Store,
  group: 'business',
  keywords: ['unidade', 'filial', 'loja'],
}

function useUnits() {
  const { units, membership } = useOrg()
  const orgActions = useOrgMenuActions()
  const unitsUnlimited = useCapability('units.unlimited')
  const manage = operatesCrossUnit(membership)
  const canCreate = orgActions !== null && manage
  const needsUpgrade = !unitsUnlimited && units.length > 0
  const { upgrade } = useUpgradeCheckout()
  return {
    list: units,
    visible: manage,
    manage,
    create: canCreate
      ? () => {
          if (needsUpgrade) upgrade()
          else orgActions.openNewUnit()
        }
      : null,
  }
}

function AppearanceSettings() {
  return (
    <SettingsGroup title="Geral">
      <SettingsItem label="Tema">
        <ThemeSetting />
      </SettingsItem>
    </SettingsGroup>
  )
}

function AppSection({
  section,
  loaded,
  reload,
}: {
  section: SettingsSectionKey
  loaded: LoadedSection | null
  reload: () => Promise<void>
}) {
  if (loaded === null || loaded.section !== section) return <SectionSkeleton />
  return (
    <SettingsModalProvider value={{ reload }}>
      <PullToRefresh onRefresh={reload}>
        <SectionPanel loaded={loaded} />
      </PullToRefresh>
    </SettingsModalProvider>
  )
}

function SectionSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-full max-w-md" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}
