import type { Membership } from '@/domain'
import { operatesCrossUnit } from '@/domain'

export type SettingsSectionKey =
  'organizations' | 'fiscal' | 'team' | 'privacy' | 'billing' | 'notifications' | 'import'

export type SettingsModalKey = 'account' | 'appearance' | 'units' | 'context' | SettingsSectionKey

export type SettingsSectionAccess =
  'member' | 'crossUnit' | 'canManageOperators' | 'canManageBilling' | 'owner'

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
    key: 'organizations',
    href: '/organizations',
    label: 'Negócio',
    description: 'O negócio selecionado e as unidades dele.',
    keywords: [
      'empresa',
      'unidades',
      'lojas',
      'site',
      'identidade pública',
      'logo',
      'banner',
      'segmento',
    ],
    access: 'crossUnit',
  },
  {
    key: 'fiscal',
    href: '/orders',
    label: 'Notas fiscais',
    description: 'Certificado, NFC-e, NF-e e NFS-e da unidade e os cadastros fiscais do negócio.',
    keywords: [
      'nota fiscal',
      'nfc-e',
      'nf-e',
      'nfs-e',
      'certificado',
      'a1',
      'sefaz',
      'csc',
      'inscrição estadual',
      'cnpj',
      'formalizar',
      'difal',
      'cadastros fiscais',
    ],
    access: 'crossUnit',
  },
  {
    key: 'team',
    href: '/team',
    label: 'Equipe',
    description: 'Membros, convites, cargos e permissões.',
    keywords: [
      'membros',
      'convites',
      'profissionais',
      'funcionários',
      'papéis',
      'cargos',
      'permissões',
      'acesso',
      'gerente',
      'recepção',
    ],
    access: 'canManageOperators',
  },
  {
    key: 'billing',
    href: '/settings/billing',
    label: 'Cobrança',
    description: 'Seu plano, unidades cobradas e assinatura do Oilio.',
    keywords: ['plano', 'assinatura', 'pagamento', 'fatura', 'unidades'],
    access: 'canManageBilling',
  },
  {
    key: 'notifications',
    href: '/settings/notifications',
    label: 'Notificações',
    description: 'As mensagens automáticas enviadas por WhatsApp.',
    keywords: ['whatsapp', 'mensagens', 'lembretes', 'modelos'],
    access: 'canManageOperators',
  },
  {
    key: 'import',
    href: '/orders',
    label: 'Importar',
    description: 'Traga clientes de outro sistema.',
    keywords: ['importar', 'migrar', 'cash barber', 'trazer clientes', 'outro sistema'],
    access: 'owner',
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

export type TeamTab = 'members' | 'roles'

export type FiscalTab = 'unit' | 'registry'

export type SettingsHashAlias =
  { section: 'team'; tab: TeamTab } | { section: 'fiscal'; tab: FiscalTab }

const SETTINGS_HASH_ALIASES: Readonly<Record<string, SettingsHashAlias>> = {
  roles: { section: 'team', tab: 'roles' },
}

export type SettingsHashAliasKey = 'roles'

export function settingsHashAlias(hash: string): SettingsHashAlias | null {
  if (!hash.startsWith(SETTINGS_HASH_PREFIX)) return null
  const key = decodeURIComponent(hash.slice(SETTINGS_HASH_PREFIX.length))
  return Object.hasOwn(SETTINGS_HASH_ALIASES, key) ? (SETTINGS_HASH_ALIASES[key] ?? null) : null
}

export function settingsHash(section: SettingsModalKey | SettingsHashAliasKey): string {
  return `${SETTINGS_HASH_PREFIX}${section}`
}

export const SETTINGS_HOST_ROUTE = '/orders'

export function settingsUrl(section: SettingsModalKey | SettingsHashAliasKey): string {
  return `${SETTINGS_HOST_ROUTE}${settingsHash(section)}`
}

export type SettingsSectionFlags = { notifications: boolean }

function hasAccess(membership: Membership, access: SettingsSectionAccess): boolean {
  switch (access) {
    case 'member':
      return true
    case 'canManageOperators':
    case 'canManageBilling':
      return membership.permissions[access]
    case 'crossUnit':
      return operatesCrossUnit(membership)
    case 'owner':
      return membership.role === 'owner'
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
