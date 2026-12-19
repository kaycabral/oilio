'use client'

import { OrgDueStatus, UnitPlanStatus, useOrgUnitContext } from '@/components/org-unit-menu-items'
import { OrgUnitSettings } from '@/components/org-unit-settings'
import { SettingsSectionSkeleton } from '@/components/skeletons/settings-skeleton'
import { operatesCrossUnit } from '@/domain'
import {
  loadBillingSection,
  loadFiscalSection,
  loadImportSection,
  loadNotificationsSection,
  loadOrganizationsSection,
  loadPrivacySection,
  loadTeamSection,
  type BillingSectionData,
  type FiscalSectionData,
  type ImportSectionData,
  type NotificationsSectionData,
  type OrganizationsSectionData,
  type PrivacySectionData,
  type TeamSectionData,
} from '@/features/settings/adapters/settings-loaders'
import {
  SETTINGS_HASH_PREFIX,
  settingsHash,
  settingsHashAlias,
  visibleSettingsSections,
  type SettingsModalKey,
  type SettingsSectionKey,
  type TeamTab,
} from '@/features/settings/core/settings-sections'
import { AccountProfile } from '@/features/settings/ui/AccountProfile'
import {
  BillingPanelSection,
  FiscalPanel,
  ImportPanel,
  NotificationsPanel,
  OrganizationsPanel,
  PrivacyPanel,
  TeamPanel,
} from '@/features/settings/ui/section-panels'
import { SettingsModalProvider } from '@/features/settings/ui/settings-modal-context'
import { UnitSettings } from '@/features/units/ui/UnitSettings'
import { signOutToLogin } from '@/shared/auth/sign-out'
import { isFeatureEnabled } from '@/shared/flags'
import { useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import {
  PullToRefresh,
  SettingsDialog,
  SettingsGroup,
  SettingsItem,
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
  Palette,
  ReceiptText,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

const HASH_SECTION_PREFIX = SETTINGS_HASH_PREFIX.slice(1, -1)

const HASH_RESYNC_EVENT = 'cbrl:hash-section'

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
  fiscal: ReceiptText,
  import: Import,
}

type LoadedSection =
  | { section: 'privacy'; data: PrivacySectionData }
  | { section: 'billing'; data: BillingSectionData }
  | { section: 'notifications'; data: NotificationsSectionData }
  | { section: 'organizations'; data: OrganizationsSectionData }
  | { section: 'team'; data: TeamSectionData }
  | { section: 'fiscal'; data: FiscalSectionData }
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
    case 'fiscal': {
      const r = await loadFiscalSection()
      return r.ok ? { ok: true, loaded: { section: 'fiscal', data: r.data } } : r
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

type SectionTabs = {
  team: TeamTab
  setTeam: (tab: TeamTab) => void
}

function SectionPanel({ loaded, tabs }: { loaded: LoadedSection; tabs: SectionTabs }) {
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
      return <TeamPanel data={loaded.data} tab={tabs.team} onTabChange={tabs.setTeam} />
    case 'fiscal':
      return <FiscalPanel data={loaded.data} />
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
  const { orgId, orgName, unitLabel } = useOrgUnitContext()
  const sections = useMemo<SettingsDialogSection<SettingsModalKey>[]>(() => {
    const app: SettingsDialogSection<SettingsModalKey>[] = visibleSettingsSections(membership, {
      notifications: isFeatureEnabled('notifications'),
    }).map((s) => ({
      key: s.key,
      label: s.label,
      icon: SECTION_ICONS[s.key],
      group: s.key === 'billing' ? 'account' : 'oilio',
      keywords: s.keywords,
    }))
    if (units.visible) {
      const at = app.findIndex((s) => s.key === 'organizations') + 1
      app.splice(at, 0, UNITS_SECTION)
    }
    const head = isMobile ? [CONTEXT_SECTION, ACCOUNT_SECTION] : [ACCOUNT_SECTION]
    const billing = app.filter((s) => s.group === 'account')
    const last = APP_TAIL.flatMap((key) => app.filter((s) => s.key === key))
    const middle = app.filter((s) => s.group !== 'account' && !APP_TAIL.includes(s.key))
    return [...head, ...billing, APPEARANCE_SECTION, ...middle, ...last]
  }, [membership, units.visible, isMobile])
  const visibleKeys = useMemo(() => sections.map((s) => s.key), [sections])
  const { section, open, close } = useHashSection<SettingsModalKey>(
    HASH_SECTION_PREFIX,
    visibleKeys,
  )

  const [teamTab, setTeamTab] = useState<TeamTab>('members')
  useEffect(() => {
    const followAlias = () => {
      const alias = settingsHashAlias(window.location.hash)
      if (!alias) return
      setTeamTab(alias.tab)
      if (visibleKeys.includes(alias.section)) open(alias.section)
    }
    followAlias()
    window.addEventListener('hashchange', followAlias)
    window.addEventListener(HASH_RESYNC_EVENT, followAlias)
    return () => {
      window.removeEventListener('hashchange', followAlias)
      window.removeEventListener(HASH_RESYNC_EVENT, followAlias)
    }
  }, [open, visibleKeys])
  const tabs = useMemo<SectionTabs>(() => ({ team: teamTab, setTeam: setTeamTab }), [teamTab])

  const pathname = usePathname()
  const lastPathname = useRef(pathname)
  useEffect(() => {
    if (lastPathname.current === pathname) return
    lastPathname.current = pathname
    const timer = setTimeout(() => {
      const { hash } = window.location
      const alias = settingsHashAlias(hash)
      const target =
        alias && visibleKeys.includes(alias.section)
          ? alias.section
          : visibleKeys.find((key) => hash === `${SETTINGS_HASH_PREFIX}${key}`)
      if (target) open(target)
      else close()
    }, 0)
    return () => clearTimeout(timer)
  }, [pathname, close, open, visibleKeys])

  const scope = `${membership.orgId}:${orgContext.activeUnitId ?? ''}`
  const [cache, setCache] = useState<{
    scope: string
    sections: Partial<Record<SettingsSectionKey, LoadedSection>>
  }>({ scope, sections: {} })
  const sectionCache = cache.scope === scope ? cache.sections : {}
  const loaded = section && isLoadedSection(section) ? (sectionCache[section] ?? null) : null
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
      setCache((prev) => ({
        scope,
        sections: { ...(prev.scope === scope ? prev.sections : {}), [target]: result.loaded },
      }))
    },
    [router, close, scope],
  )

  useEffect(() => {
    if (!section) {
      requestId.current++
      setCache((prev) => (Object.keys(prev.sections).length === 0 ? prev : { scope, sections: {} }))
      return
    }
    if (!isLoadedSection(section)) {
      requestId.current++
      return
    }
    void load(section)
  }, [section, load, orgContext, scope])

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
      groupLabels={{ account: 'Conta', oilio: 'App' }}
      appearance="appearance"
      account={{ name: user.displayName, secondary: user.email, avatarUrl: user.avatarUrl }}
      context={{
        name: orgName,
        secondary: unitLabel,
        shape: 'square',
        colorSeed: orgId,
        nameStatus: <OrgDueStatus />,
        status: <UnitPlanStatus />,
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
      {section === 'units' ? <UnitSettings unit={units.active} manage={units.manage} /> : null}
      {isLoadedSection(section) ? (
        <AppSection section={section} loaded={loaded} reload={reload} tabs={tabs} />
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

const APP_TAIL: readonly SettingsModalKey[] = ['import', 'privacy']

const UNITS_SECTION: SettingsDialogSection<SettingsModalKey> = {
  key: 'units',
  label: 'Unidade',
  icon: Store,
  group: 'oilio',
  keywords: ['unidade', 'filial', 'loja', 'endereço', 'horário', 'excluir'],
}

function useUnits() {
  const { units, activeUnitId, membership } = useOrg()
  const manage = operatesCrossUnit(membership)
  return {
    active: units.find((u) => u.id === activeUnitId) ?? null,
    visible: manage,
    manage,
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
  tabs,
}: {
  section: SettingsSectionKey
  loaded: LoadedSection | null
  reload: () => Promise<void>
  tabs: SectionTabs
}) {
  if (loaded === null || loaded.section !== section) return <SettingsSectionSkeleton />
  return (
    <SettingsModalProvider value={{ reload }}>
      <PullToRefresh onRefresh={reload}>
        <SectionPanel loaded={loaded} tabs={tabs} />
      </PullToRefresh>
    </SettingsModalProvider>
  )
}
