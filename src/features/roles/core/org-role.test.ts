import { defaultPermissionsForRole } from '@/domain'
import { describe, expect, it } from 'vitest'

import {
  applyToggle,
  grantedCount,
  impactWarning,
  isToggleOn,
  memberCountLabel,
  parseRoleForm,
  PERMISSION_GROUPS,
  PERMISSION_KEYS,
  permissionGroupsFor,
  roleErrorMessage,
  roleKindOf,
  roleSummary,
  roleTag,
  type PermissionGroup,
} from './org-role'

const toggle = (id: string) => {
  const found = PERMISSION_GROUPS.flatMap((g) => g.toggles).find((t) => t.id === id)
  if (!found) throw new Error(id)
  return found
}

function form(entries: [string, string][]): FormData {
  const data = new FormData()
  for (const [key, value] of entries) data.append(key, value)
  return data
}

describe('permission groups', () => {
  it('cover each of the 15 flags exactly once', () => {
    const keys = PERMISSION_GROUPS.flatMap((g) => g.toggles.flatMap((t) => t.keys))
    expect(PERMISSION_KEYS).toHaveLength(15)
    expect([...keys].sort()).toEqual([...PERMISSION_KEYS].sort())
  })

  it('turns "Cancelar e desfazer vendas" on alone, without the finances', () => {
    const on = applyToggle(defaultPermissionsForRole('receptionist'), toggle('voidSales'), true)

    expect(on.canVoidSales).toBe(true)
    expect(on.canViewFinancials).toBe(false)
    expect(toggle('voidSales').label).toBe('Cancelar e desfazer vendas')
  })

  it('turns "Ter agenda própria" into agenda and bookable together', () => {
    const off = defaultPermissionsForRole('receptionist')
    const on = applyToggle(off, toggle('agenda'), true)
    expect(on.canHaveAgenda && on.canBeBooked).toBe(true)
    expect(isToggleOn(on, toggle('agenda'))).toBe(true)
    expect(isToggleOn({ ...on, canBeBooked: false }, toggle('agenda'))).toBe(false)
    expect(off.canHaveAgenda).toBe(false)
  })
})

describe('roleKindOf', () => {
  it('maps team management to manager, then agenda to professional, else reception', () => {
    expect(roleKindOf(defaultPermissionsForRole('manager'))).toBe('manager')
    expect(roleKindOf(defaultPermissionsForRole('member_operator'))).toBe('member_operator')
    expect(roleKindOf(defaultPermissionsForRole('receptionist'))).toBe('receptionist')
    expect(
      roleKindOf({ ...defaultPermissionsForRole('member_operator'), canManageOperators: true }),
    ).toBe('manager')
  })
})

describe('labels', () => {
  it('tags owner, defaults and custom roles', () => {
    expect(roleTag(null)).toBe('Fixo')
    expect(roleTag({ baseKey: 'manager' })).toBe('Padrão')
    expect(roleTag({ baseKey: null })).toBe('Criado')
  })

  it('summarizes members and granted flags', () => {
    expect(memberCountLabel(0)).toBe('Nenhum membro')
    expect(memberCountLabel(1)).toBe('1 membro')
    expect(grantedCount(defaultPermissionsForRole('owner'))).toBe(11)
    expect(roleSummary(defaultPermissionsForRole('receptionist'), 2)).toBe('2 membros · 3 de 15')
  })

  it('warns who a change reaches', () => {
    expect(impactWarning([])).toBeNull()
    expect(impactWarning(['Ana'])).toBe('Esta mudança vale para 1 membro: Ana.')
    expect(impactWarning(['Ana', 'Bia'])).toBe('Esta mudança vale para 2 membros: Ana e Bia.')
    expect(impactWarning(['Ana', 'Bia', 'Caio', 'Duda', 'Eva'])).toBe(
      'Esta mudança vale para 5 membros: Ana, Bia, Caio e mais 2.',
    )
  })
})

describe('parseRoleForm', () => {
  it('reads name, optional description and granted flags', () => {
    const parsed = parseRoleForm(
      form([
        ['name', '  Caixa   noturno '],
        ['description', ' '],
        ['permissions', 'canViewFinancials'],
        ['permissions', 'bogus'],
      ]),
    )
    expect(parsed).toEqual({
      name: 'Caixa noturno',
      description: null,
      permissions: Object.fromEntries(PERMISSION_KEYS.map((k) => [k, k === 'canViewFinancials'])),
    })
  })

  it('refuses a missing or long name and a long description', () => {
    expect(parseRoleForm(form([['name', ' ']]))).toBe('Informe o nome do cargo')
    expect(parseRoleForm(form([['name', 'x'.repeat(61)]]))).toBe('Use até 60 caracteres no nome')
    expect(
      parseRoleForm(
        form([
          ['name', 'Caixa'],
          ['description', 'x'.repeat(201)],
        ]),
      ),
    ).toBe('Use até 200 caracteres na descrição')
  })
})

describe('roleErrorMessage', () => {
  it('translates the role functions errors', () => {
    expect(roleErrorMessage({ message: 'role_in_use' })).toMatch(/tem membros/)
    expect(roleErrorMessage({ code: '23505', message: 'dup' })).toBe(
      'Já existe um cargo com esse nome.',
    )
    expect(roleErrorMessage({ message: 'other' })).toBeNull()
    expect(roleErrorMessage({})).toBeNull()
  })
})

describe('permissionGroupsFor', () => {
  const toggleIds = (groups: readonly PermissionGroup[]) =>
    groups.flatMap((g) => g.toggles.map((t) => t.id))

  it('keeps every group for a business with appointments', () => {
    expect(permissionGroupsFor(true)).toBe(PERMISSION_GROUPS)
  })

  it('drops the customer plan toggles for a business without appointments', () => {
    const groups = permissionGroupsFor(false)
    expect(toggleIds(groups)).not.toContain('subscriptions')
    expect(toggleIds(groups)).not.toContain('plans')
    expect(toggleIds(groups)).toContain('catalog')
    expect(groups.map((g) => g.title)).toContain('Catálogo')
  })
})
