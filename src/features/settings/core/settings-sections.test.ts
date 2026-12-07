import { defaultPermissionsForRole, type Membership, type Role } from '@/domain'
import { describe, expect, it } from 'vitest'

import {
  SETTINGS_SECTIONS,
  settingsSectionMeta,
  settingsUrl,
  toSettingsSectionKey,
  visibleSettingsSections,
} from './settings-sections'

const FLAG_ON = { notifications: true }
const FLAG_OFF = { notifications: false }

function membership(role: Role, unit: string | null = null): Membership {
  return {
    id: `org_${role}`,
    orgId: 'org',
    userId: role,
    role,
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
      'team',
      'roles',
      'billing',
      'notifications',
      'import',
      'privacy',
    ])
  })

  it('keeps Importar for the owner only', () => {
    const keys = visibleSettingsSections(membership('manager'), FLAG_ON).map((s) => s.key)
    expect(keys).toEqual(['organizations', 'team', 'roles', 'billing', 'notifications', 'privacy'])
  })

  it('hides Negócios from a manager locked to one unit, keeping Equipe', () => {
    const keys = visibleSettingsSections(membership('manager', 'unit-1'), FLAG_ON).map((s) => s.key)
    expect(keys).not.toContain('organizations')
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
  it('points the old full-page routes at the modal section', () => {
    expect(settingsUrl('team')).toBe('/orders#settings/team')
    expect(settingsUrl('organizations')).toBe('/orders#settings/organizations')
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
