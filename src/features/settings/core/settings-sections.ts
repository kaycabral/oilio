import type { Role } from '@/domain'
import { canManageOrg } from '@/domain'

export type SettingsSectionKey = 'profile' | 'privacy' | 'billing' | 'notifications'

export type SettingsModalKey = 'account' | 'appearance' | SettingsSectionKey

export type SettingsSection = {
  key: SettingsSectionKey
  href: string
  label: string
  description: string
  keywords: readonly string[]
  requiresManage: boolean
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    key: 'profile',
    href: '/settings/profile',
    label: 'Perfil',
    description: 'Seus dados pessoais, usados em todas as telas.',
    keywords: ['nome', 'telefone', 'dados pessoais', 'editar perfil'],
    requiresManage: false,
  },
  {
    key: 'billing',
    href: '/settings/billing',
    label: 'Cobrança',
    description: 'Seu plano, unidades cobradas e assinatura do Oilio.',
    keywords: ['plano', 'assinatura', 'pagamento', 'fatura', 'unidades'],
    requiresManage: true,
  },
  {
    key: 'notifications',
    href: '/settings/notifications',
    label: 'Notificações',
    description: 'As mensagens automáticas enviadas por WhatsApp.',
    keywords: ['whatsapp', 'mensagens', 'lembretes', 'modelos'],
    requiresManage: true,
  },
  {
    key: 'privacy',
    href: '/settings/privacy',
    label: 'Privacidade',
    description: 'Seus direitos de dados (LGPD): exportar e excluir.',
    keywords: ['lgpd', 'dados', 'exportar', 'excluir'],
    requiresManage: false,
  },
]

export function settingsSectionMeta(key: SettingsSectionKey): SettingsSection {
  const meta = SETTINGS_SECTIONS.find((section) => section.key === key)
  if (!meta) throw new Error(`unknown settings section: ${key}`)
  return meta
}

export function toSettingsSectionKey(value: string | null): SettingsSectionKey | null {
  return SETTINGS_SECTIONS.find((section) => section.key === value)?.key ?? null
}

export const SETTINGS_HASH_PREFIX = '#settings/'

export function settingsHash(section: SettingsModalKey): string {
  return `${SETTINGS_HASH_PREFIX}${section}`
}

export type SettingsSectionFlags = { notifications: boolean }

export function visibleSettingsSections(
  role: Role,
  flags: SettingsSectionFlags,
): SettingsSection[] {
  const canManage = canManageOrg(role)
  return SETTINGS_SECTIONS.filter((section) => {
    if (section.requiresManage && !canManage) return false
    if (section.key === 'notifications' && !flags.notifications) return false
    return true
  })
}
