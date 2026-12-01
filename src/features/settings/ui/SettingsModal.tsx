'use client'

import { useOrgMenuActions } from '@/components/org-unit-menu-items'
import { canManageOrg, operatesCrossUnit } from '@/domain'
import {
  loadBillingSection,
  loadNotificationsSection,
  loadOrganizationsSection,
  loadPrivacySection,
  loadTeamSection,
  type BillingSectionData,
  type NotificationsSectionData,
  type OrganizationsSectionData,
  type PrivacySectionData,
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
import { openSettings } from '@/features/settings/ui/open-settings'
import {
  BillingPanelSection,
  NotificationsPanel,
  OrganizationsPanel,
  PrivacyPanel,
  TeamPanel,
} from '@/features/settings/ui/section-panels'
import { SettingsModalProvider } from '@/features/settings/ui/settings-modal-context'
import { signOutClient } from '@/shared/auth/sign-out'
import { isFeatureEnabled } from '@/shared/flags'
import { useCapability, useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import {
  AppBarActions,
  AppBarButton,
  Button,
  SettingsDialog,
  SettingsEmpty,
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
  Check,
  CircleUser,
  CreditCard,
  Palette,
  Plus,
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
}

type LoadedSection =
  | { section: 'privacy'; data: PrivacySectionData }
  | { section: 'billing'; data: BillingSectionData }
  | { section: 'notifications'; data: NotificationsSectionData }
  | { section: 'organizations'; data: OrganizationsSectionData }
  | { section: 'team'; data: TeamSectionData }

type LoadOutcome = { ok: true; loaded: LoadedSection } | { ok: false; redirectTo: string }

function isLoadedSection(key: SettingsModalKey): key is SettingsSectionKey {
  return key !== 'account' && key !== 'appearance' && key !== 'units'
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
    case 'notifications': {
      const r = await loadNotificationsSection()
      return r.ok ? { ok: true, loaded: { section: 'notifications', data: r.data } } : r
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
  }
}

export function SettingsModal() {
  const router = useRouter()
  const orgContext = useOrg()
  const { membership, user } = orgContext
  const orgActions = useOrgMenuActions()
  const units = useUnits()
  const isMobile = useIsMobile()
  const sections = useMemo<SettingsDialogSection<SettingsModalKey>[]>(
    () =>
      [
        ACCOUNT_SECTION,
        APPEARANCE_SECTION,
        ...visibleSettingsSections(membership, {
          notifications: isFeatureEnabled('notifications'),
        }).map((s) => ({
          key: s.key,
          label: s.label,
          icon: SECTION_ICONS[s.key],
          group: 'oilio',
          keywords: s.keywords,
        })),
      ].flatMap((s) =>
        s.key === 'organizations' && isMobile && units.visible ? [s, UNITS_SECTION] : [s],
      ),
    [membership, isMobile, units.visible],
  )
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

  const reload = useCallback(() => {
    if (section && isLoadedSection(section)) void load(section)
  }, [section, load])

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
      groupLabels={{ account: 'Conta', oilio: 'Oilio' }}
      appearance="appearance"
      workspaces={{
        items: orgContext.orgs.map((o) => ({
          id: o.id,
          name: o.name,
          description: user.email ?? undefined,
        })),
        current: orgContext.org.id,
        onSelect: (id) => {
          if (id !== orgContext.org.id) void orgContext.setActiveOrg(id)
        },
        onAdd:
          orgActions !== null && canManageOrg(membership.role)
            ? () => orgActions.openNewOrg()
            : undefined,
        addLabel: 'Novo negócio',
      }}
      signOut={{
        onSelect: () => {
          void signOutClient().then(() => {
            router.replace('/login')
            router.refresh()
          })
        },
      }}
    >
      {section === 'account' ? (
        <AccountProfile
          account={{ name: user.displayName, email: user.email, avatarUrl: user.avatarUrl }}
          defaults={{
            name: user.displayName ?? '',
            mobile: user.mobile ?? '',
            birthDate: user.birthDate ?? '',
          }}
        />
      ) : null}
      {section === 'appearance' ? <AppearanceSettings /> : null}
      {section === 'units' ? <UnitsSettings units={units} /> : null}
      {isLoadedSection(section) ? (
        <AppSection section={section} loaded={loaded} reload={reload} />
      ) : null}
    </SettingsDialog>
  )
}

const UNITS_SECTION: SettingsDialogSection<SettingsModalKey> = {
  key: 'units',
  label: 'Unidades',
  icon: Store,
  group: 'oilio',
  keywords: ['unidade', 'filial', 'loja'],
}

function useUnits() {
  const { units, activeUnitId, unitLocked, membership, setActiveUnit } = useOrg()
  const orgActions = useOrgMenuActions()
  const unitsUnlimited = useCapability('units.unlimited')
  const canSwitch = !unitLocked && units.length >= 2
  const canCreate = orgActions !== null && operatesCrossUnit(membership)
  const needsUpgrade = !unitsUnlimited && units.length > 0
  return {
    list: units,
    activeUnitId,
    visible: units.length > 0 || canCreate,
    switchTo: canSwitch ? (id: string) => void setActiveUnit(id) : null,
    create: canCreate
      ? () => {
          if (needsUpgrade) openSettings('billing')
          else orgActions.openNewUnit()
        }
      : null,
  }
}

function UnitsSettings({ units }: { units: ReturnType<typeof useUnits> }) {
  const { create, switchTo } = units
  return (
    <SettingsGroup listLabel="Unidades">
      {create ? (
        <AppBarActions>
          <AppBarButton aria-label="Nova unidade" onClick={create}>
            <Plus aria-hidden />
          </AppBarButton>
        </AppBarActions>
      ) : null}
      {units.list.length === 0 ? <SettingsEmpty>Nenhuma unidade ainda.</SettingsEmpty> : null}
      {units.list.map((unit) => {
        const current = unit.id === units.activeUnitId
        let control: React.ReactNode = null
        if (current) control = <Check aria-label="Unidade atual" className="text-primary size-5" />
        else if (switchTo)
          control = (
            <Button variant="outline" size="sm" onClick={() => switchTo(unit.id)}>
              Usar
            </Button>
          )
        return (
          <SettingsItem key={unit.id} as="li" label={unit.name}>
            {control}
          </SettingsItem>
        )
      })}
    </SettingsGroup>
  )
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
  reload: () => void
}) {
  if (loaded === null || loaded.section !== section) return <SectionSkeleton />
  return (
    <SettingsModalProvider value={{ reload }}>
      <SectionPanel loaded={loaded} />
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
