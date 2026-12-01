'use client'

import { AccountProfile } from '@/features/settings/ui/AccountProfile'
import { signOutClient } from '@/shared/auth/sign-out'
import {
  SettingsDialog,
  SettingsGroup,
  SettingsItem,
  ThemeSetting,
  useHashSection,
  type SettingsDialogSection,
} from '@cbrl/design'
import { CircleUser, Palette } from 'lucide-react'
import { useRouter } from 'next/navigation'

export type MeSettingsKey = 'account' | 'appearance'

export const ME_SETTINGS_PREFIX = 'settings'

const SECTIONS: SettingsDialogSection<MeSettingsKey>[] = [
  {
    key: 'account',
    label: 'Conta',
    mobileLabel: 'Perfil',
    icon: CircleUser,
    group: 'account',
    keywords: ['perfil', 'nome', 'celular', 'nascimento', 'dados pessoais'],
  },
  {
    key: 'appearance',
    label: 'Aparência',
    icon: Palette,
    group: 'appearance',
    keywords: ['tema', 'claro', 'escuro', 'sistema'],
  },
]

const KEYS = SECTIONS.map((s) => s.key)

export type MeSettingsUser = {
  name: string | null
  email: string | null
  avatarUrl: string | null
  mobile: string | null
  birthDate: string | null
}

export function MeSettingsModal({ user }: { user: MeSettingsUser }) {
  const router = useRouter()
  const { section, open, close } = useHashSection<MeSettingsKey>(ME_SETTINGS_PREFIX, KEYS)
  if (!section) return null
  return (
    <SettingsDialog
      open
      onOpenChange={(next) => {
        if (!next) close()
      }}
      sections={SECTIONS}
      value={section}
      onValueChange={open}
      groupLabels={{ account: 'Conta' }}
      appearance="appearance"
      account={{
        name: user.name,
        secondary: user.email,
        avatarUrl: user.avatarUrl,
        section: 'account',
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
          account={{ name: user.name, email: user.email, avatarUrl: user.avatarUrl }}
          defaults={{
            name: user.name ?? '',
            mobile: user.mobile ?? '',
            birthDate: user.birthDate ?? '',
          }}
        />
      ) : null}
      {section === 'appearance' ? (
        <SettingsGroup title="Geral">
          <SettingsItem label="Tema">
            <ThemeSetting />
          </SettingsItem>
        </SettingsGroup>
      ) : null}
    </SettingsDialog>
  )
}
