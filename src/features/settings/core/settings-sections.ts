import type { Membership } from '@/domain'
import { canManageOrg, operatesCrossUnit } from '@/domain'

export type SettingsSectionKey =
  'profile' | 'organizations' | 'team' | 'privacy' | 'billing' | 'notifications'

export type SettingsModalKey = 'account' | 'appearance' | SettingsSectionKey

export type SettingsSectionAccess = 'member' | 'manage' | 'crossUnit'

export type SettingsSection = {
  key: SettingsSectionKey
  href: string
  label: string
  description: string
  keywords: readonly string[]
  access: SettingsSectionAccess
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    key: 'profile',
    href: '/settings/profile',
    label: 'Perfil',
    description: 'Seus dados pessoais, usados em todas as telas.',
    keywords: ['nome', 'telefone', 'dados pessoais', 'editar perfil'],
    access: 'member',
  },
  {
    key: 'organizations',
    href: '/organizations',
    label: 'Negócios',
    description: 'Seus negócios e as unidades de cada um.',
    keywords: ['negócio', 'empresa', 'unidades', 'lojas', 'cnpj', 'endereço', 'segmento'],
    access: 'crossUnit',
  },
  {
    key: 'team',
    href: '/team',
    label: 'Equipe',
    description: 'Membros, papéis e convites.',
    keywords: ['membros', 'convites', 'profissionais', 'funcionários', 'papéis', 'permissões'],
    access: 'manage',
  },
  {
    key: 'billing',
    href: '/settings/billing',
    label: 'Cobrança',
    description: 'Seu plano, unidades cobradas e assinatura do Oilio.',
    keywords: ['plano', 'assinatura', 'pagamento', 'fatura', 'unidades'],
    access: 'manage',
  },
  {
    key: 'notifications',
    href: '/settings/notifications',
    label: 'Notificações',
    description: 'As mensagens automáticas enviadas por WhatsApp.',
    keywords: ['whatsapp', 'mensagens', 'lembretes', 'modelos'],
    access: 'manage',
  },
  {
    key: 'privacy',
    href: '/settings/privacy',
    label: 'Privacidade',
    description: 'Seus direitos de dados (LGPD): exportar e excluir.',
    keywords: ['lgpd', 'dados', 'exportar', 'excluir'],
    access: 'member',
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

export const SETTINGS_HOST_ROUTE = '/dashboard'

export function settingsUrl(section: SettingsModalKey): string {
  return `${SETTINGS_HOST_ROUTE}${settingsHash(section)}`
}

export type SettingsSectionFlags = { notifications: boolean }

function hasAccess(membership: Membership, access: SettingsSectionAccess): boolean {
  switch (access) {
    case 'member':
      return true
    case 'manage':
      return canManageOrg(membership.role)
    case 'crossUnit':
      return operatesCrossUnit(membership)
  }
}

export function visibleSettingsSections(
  membership: Membership,
  flags: SettingsSectionFlags,
): SettingsSection[] {
  return SETTINGS_SECTIONS.filter((section) => {
    if (!hasAccess(membership, section.access)) return false
    if (section.key === 'notifications' && !flags.notifications) return false
    return true
  })
}
