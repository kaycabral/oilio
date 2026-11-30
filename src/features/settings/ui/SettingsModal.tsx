'use client'

import {
  loadBillingSection,
  loadNotificationsSection,
  loadPrivacySection,
  loadProfileSection,
  type BillingSectionData,
  type NotificationsSectionData,
  type PrivacySectionData,
  type ProfileSectionData,
} from '@/features/settings/adapters/settings-loaders'
import {
  SETTINGS_HASH_PREFIX,
  settingsHash,
  visibleSettingsSections,
  type SettingsModalKey,
  type SettingsSectionKey,
} from '@/features/settings/core/settings-sections'
import {
  BillingPanelSection,
  NotificationsPanel,
  PrivacyPanel,
  ProfilePanel,
} from '@/features/settings/ui/section-panels'
import { SettingsModalProvider } from '@/features/settings/ui/settings-modal-context'
import { isFeatureEnabled } from '@/shared/flags'
import { useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import {
  AccountSettings,
  SettingsDialog,
  SettingsGroup,
  SettingsItem,
  Skeleton,
  ThemeSetting,
  useHashSection,
  type SettingsDialogSection,
} from '@cbrl/design'
import { Bell, CircleUser, CreditCard, Palette, ShieldCheck, UserPen } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

const HASH_SECTION_PREFIX = SETTINGS_HASH_PREFIX.slice(1, -1)

export { settingsHash }

const ACCOUNT_SECTION: SettingsDialogSection<SettingsModalKey> = {
  key: 'account',
  label: 'Conta',
  icon: CircleUser,
  group: 'account',
  keywords: ['perfil', 'foto', 'nome', 'e-mail'],
}

const APPEARANCE_SECTION: SettingsDialogSection<SettingsModalKey> = {
  key: 'appearance',
  label: 'Aparência',
  icon: Palette,
  group: 'appearance',
  keywords: ['tema', 'claro', 'escuro', 'modo escuro', 'sistema'],
}

const SECTION_ICONS: Record<SettingsSectionKey, SettingsDialogSection['icon']> = {
  profile: UserPen,
  billing: CreditCard,
  notifications: Bell,
  privacy: ShieldCheck,
}

type LoadedSection =
  | { section: 'profile'; data: ProfileSectionData }
  | { section: 'privacy'; data: PrivacySectionData }
  | { section: 'billing'; data: BillingSectionData }
  | { section: 'notifications'; data: NotificationsSectionData }

type LoadOutcome = { ok: true; loaded: LoadedSection } | { ok: false; redirectTo: string }

function isLoadedSection(key: SettingsModalKey): key is SettingsSectionKey {
  return key !== 'account' && key !== 'appearance'
}

async function loadSection(target: SettingsSectionKey): Promise<LoadOutcome> {
  switch (target) {
    case 'profile': {
      const r = await loadProfileSection()
      return r.ok ? { ok: true, loaded: { section: 'profile', data: r.data } } : r
    }
    case 'privacy': {
      const r = await loadPrivacySection()
      return r.ok ? { ok: true, loaded: { section: 'privacy', data: r.data } } : r
    }
    case 'billing': {
      const r = await loadBillingSection()
      return r.ok ? { ok: true, loaded: { section: 'billing', data: r.data } } : r
    }
    case 'notifications': {
      const r = await loadNotificationsSection()
      return r.ok ? { ok: true, loaded: { section: 'notifications', data: r.data } } : r
    }
  }
}

function SectionPanel({ loaded }: { loaded: LoadedSection }) {
  switch (loaded.section) {
    case 'profile':
      return <ProfilePanel data={loaded.data} />
    case 'privacy':
      return <PrivacyPanel data={loaded.data} />
    case 'notifications':
      return <NotificationsPanel data={loaded.data} />
    case 'billing':
      return <BillingPanelSection data={loaded.data} />
  }
}

export function SettingsModal() {
  const router = useRouter()
  const { membership, user } = useOrg()
  const sections = useMemo<SettingsDialogSection<SettingsModalKey>[]>(
    () => [
      ACCOUNT_SECTION,
      APPEARANCE_SECTION,
      ...visibleSettingsSections(membership.role, {
        notifications: isFeatureEnabled('notifications'),
      }).map((s) => ({
        key: s.key,
        label: s.label,
        icon: SECTION_ICONS[s.key],
        group: 'oilio',
        keywords: s.keywords,
      })),
    ],
    [membership.role],
  )
  const visibleKeys = useMemo(() => sections.map((s) => s.key), [sections])
  const { section, open, close } = useHashSection<SettingsModalKey>(
    HASH_SECTION_PREFIX,
    visibleKeys,
  )

  const [loaded, setLoaded] = useState<LoadedSection | null>(null)
  const [loading, setLoading] = useState(false)
  const requestId = useRef(0)

  const load = useCallback(
    async (target: SettingsSectionKey) => {
      const id = ++requestId.current
      setLoading(true)
      const result = await loadSection(target)
      if (id !== requestId.current) return
      if (!result.ok) {
        close()
        router.push(toRoute(result.redirectTo))
        return
      }
      setLoaded(result.loaded)
      setLoading(false)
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
  }, [section, load])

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
    >
      {section === 'account' ? (
        <AccountSettings
          account={{ name: user.displayName, email: user.email, avatarUrl: user.avatarUrl }}
        />
      ) : null}
      {section === 'appearance' ? <AppearanceSettings /> : null}
      {isLoadedSection(section) ? (
        <AppSection section={section} loaded={loading ? null : loaded} reload={reload} />
      ) : null}
    </SettingsDialog>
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
