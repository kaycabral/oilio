import { defaultPermissionsForRole, type AccessKind, type Membership } from '@/domain'
import { describe, expect, it } from 'vitest'

import {
  SETTINGS_SECTIONS,
  settingsHashAlias,
  settingsSectionMeta,
  settingsUrl,
  toSettingsSectionKey,
  visibleSettingsSections,
} from './settings-sections'

const FLAG_ON = { notifications: true }
const FLAG_OFF = { notifications: false }

function membership(role: AccessKind, unit: string | null = null): Membership {
  return {
    id: `org_${role}`,
    orgId: 'org',
    userId: role,
    accessKind: role,
    status: 'active',
    invitedBy: null,
    joinedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    accessUnitIds: unit ? [unit] : null,
    permissions: defaultPermissionsForRole(role),
  }
}

describe('visibleSettingsSections', () => {
  it('shows every section to the owner', () => {
    const keys = visibleSettingsSections(membership('owner'), FLAG_ON).map((s) => s.key)
    expect(keys).toEqual([
      'organizations',
      'fiscal',
      'team',
      'billing',
      'notifications',
      'import',
      'privacy',
    ])
  })

  it('keeps Importar for the owner only', () => {
    const keys = visibleSettingsSections(membership('manager'), FLAG_ON).map((s) => s.key)
    expect(keys).toEqual(['organizations', 'fiscal', 'team', 'billing', 'notifications', 'privacy'])
  })

  it('hides Negócios from a manager locked to one unit, keeping Equipe', () => {
    const keys = visibleSettingsSections(membership('manager', 'unit-1'), FLAG_ON).map((s) => s.key)
    expect(keys).not.toContain('organizations')
    expect(keys).not.toContain('fiscal')
    expect(keys).toContain('team')
  })

  it('shows only Privacidade to a non-managing role', () => {
    for (const role of ['receptionist', 'member_operator'] as const) {
      const keys = visibleSettingsSections(membership(role), FLAG_ON).map((s) => s.key)
      expect(keys).toEqual(['privacy'])
    }
  })

  it('hides Notificações when its dark-launch flag is off, even for a manager', () => {
    const keys = visibleSettingsSections(membership('owner'), FLAG_OFF).map((s) => s.key)
    expect(keys).not.toContain('notifications')
  })

  it('gives every section search keywords', () => {
    for (const section of SETTINGS_SECTIONS) {
      expect(section.keywords.length).toBeGreaterThan(0)
    }
  })
})

describe('settingsUrl', () => {
  it('builds section URLs on the settings host', () => {
    expect(settingsUrl('team')).toBe('/orders#settings/team')
    expect(settingsUrl('organizations')).toBe('/orders#settings/organizations')
  })
})

describe('settingsHashAlias', () => {
  it('maps the old Cargos e permissões section to the roles tab of Equipe', () => {
    expect(settingsHashAlias('#settings/roles')).toEqual({ section: 'team', tab: 'roles' })
  })

  it('ignores current sections, other hashes and inherited keys', () => {
    expect(settingsHashAlias('#settings/team')).toBeNull()
    expect(settingsHashAlias('#other/roles')).toBeNull()
    expect(settingsHashAlias('#settings/toString')).toBeNull()
    expect(settingsHashAlias('')).toBeNull()
  })

  it('builds alias URLs on the settings host', () => {
    expect(settingsUrl('roles')).toBe('/orders#settings/roles')
  })
})

describe('toSettingsSectionKey', () => {
  it('returns the matching key for a known section', () => {
    for (const section of SETTINGS_SECTIONS) {
      expect(toSettingsSectionKey(section.key)).toEqual(section.key)
    }
  })

  it('returns null for an unknown or missing segment', () => {
    expect(toSettingsSectionKey('unknown')).toBeNull()
    expect(toSettingsSectionKey('')).toBeNull()
    expect(toSettingsSectionKey(null)).toBeNull()
  })
})

describe('settingsSectionMeta', () => {
  it('returns a label and description for every section', () => {
    for (const section of SETTINGS_SECTIONS) {
      const meta = settingsSectionMeta(section.key)
      expect(meta.label.length).toBeGreaterThan(0)
      expect(meta.description.length).toBeGreaterThan(0)
    }
  })
})
