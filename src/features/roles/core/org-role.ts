import { MembershipPermissions, type AccessKind } from '@/domain'
import { z } from 'zod'

export const ROLE_BASE_KEYS = ['manager', 'receptionist', 'member_operator'] as const
export type RoleBaseKey = (typeof ROLE_BASE_KEYS)[number]

export const OrgRole = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  baseKey: z.enum(ROLE_BASE_KEYS).nullable(),
  permissions: MembershipPermissions,
})
export type OrgRole = z.infer<typeof OrgRole>

export type PermissionKey = keyof MembershipPermissions

export const PERMISSION_KEYS: readonly PermissionKey[] = MembershipPermissions.keyof().options

export const ROLE_NAME_MAX = 60
export const ROLE_DESCRIPTION_MAX = 200

export type RoleToggle = {
  id: string
  keys: readonly PermissionKey[]
  label: string
  description: string
}

export type PermissionGroup = { title: string; toggles: readonly RoleToggle[] }

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  {
    title: 'Agenda',
    toggles: [
      {
        id: 'agenda',
        keys: ['canHaveAgenda', 'canBeBooked'],
        label: 'Ter agenda própria',
        description: 'Aparece na agenda e recebe agendamentos dos clientes.',
      },
      {
        id: 'ownAgenda',
        keys: ['canManageOwnAgenda'],
        label: 'Gerenciar a própria agenda',
        description: 'Bloqueia horários e ajusta os próprios atendimentos.',
      },
      {
        id: 'createAppointment',
        keys: ['canCreateAppointment'],
        label: 'Agendar e remarcar',
        description: 'Marca e remarca atendimentos para os clientes.',
      },
      {
        id: 'cancelAppointment',
        keys: ['canCancelAppointment'],
        label: 'Cancelar atendimentos',
        description: 'Cancela atendimentos marcados.',
      },
    ],
  },
  {
    title: 'Clientes e vendas',
    toggles: [
      {
        id: 'customers',
        keys: ['canManageCustomers'],
        label: 'Gerenciar clientes',
        description: 'Cadastra e edita clientes.',
      },
      {
        id: 'subscriptions',
        keys: ['canManageSubscriptions'],
        label: 'Gerenciar assinaturas',
        description: 'Assina, pausa e cancela planos dos clientes.',
      },
      {
        id: 'charge',
        keys: ['canCharge'],
        label: 'Fechar vendas',
        description: 'Recebe o pagamento e fecha a venda.',
      },
      {
        id: 'voidSales',
        keys: ['canVoidSales'],
        label: 'Cancelar e desfazer vendas',
        description:
          'Cancela venda aberta e desfaz fechamento (a nota precisa ser cancelada antes).',
      },
    ],
  },
  {
    title: 'Catálogo e planos',
    toggles: [
      {
        id: 'catalog',
        keys: ['canManageCatalog'],
        label: 'Gerenciar serviços e produtos',
        description: 'Cria, edita e exclui itens do catálogo.',
      },
      {
        id: 'plans',
        keys: ['canManagePlans'],
        label: 'Gerenciar planos',
        description: 'Cria, edita e exclui planos de assinatura.',
      },
    ],
  },
  {
    title: 'Financeiro',
    toggles: [
      {
        id: 'financials',
        keys: ['canViewFinancials'],
        label: 'Ver finanças',
        description: 'Caixa, relatórios, metas e custos.',
      },
      {
        id: 'commission',
        keys: ['canEarnCommission'],
        label: 'Receber comissão',
        description: 'Ganha comissão pelos atendimentos e vendas.',
      },
    ],
  },
  {
    title: 'Equipe e empresa',
    toggles: [
      {
        id: 'team',
        keys: ['canManageOperators'],
        label: 'Gerenciar equipe e negócio',
        description: 'Convida e edita membros e cargos, unidades e configurações do negócio.',
      },
      {
        id: 'billing',
        keys: ['canManageBilling'],
        label: 'Gerenciar a assinatura do Oilio',
        description: 'Troca o plano e a forma de pagamento.',
      },
    ],
  },
]

const PLAN_TOGGLE_IDS: ReadonlySet<string> = new Set(['subscriptions', 'plans'])

/** @remarks Hides the customer plan toggles from businesses without appointments (#555). */
export function permissionGroupsFor(offersPlans: boolean): readonly PermissionGroup[] {
  if (offersPlans) return PERMISSION_GROUPS
  return PERMISSION_GROUPS.map((group) => ({
    title: group.title === 'Catálogo e planos' ? 'Catálogo' : group.title,
    toggles: group.toggles.filter((toggle) => !PLAN_TOGGLE_IDS.has(toggle.id)),
  }))
}

export function isToggleOn(permissions: MembershipPermissions, toggle: RoleToggle): boolean {
  return toggle.keys.every((key) => permissions[key])
}

export function applyToggle(
  permissions: MembershipPermissions,
  toggle: RoleToggle,
  on: boolean,
): MembershipPermissions {
  const next = { ...permissions }
  for (const key of toggle.keys) next[key] = on
  return next
}

export function grantedCount(permissions: MembershipPermissions): number {
  return PERMISSION_KEYS.filter((key) => permissions[key]).length
}

export function roleKindOf(permissions: MembershipPermissions): Exclude<AccessKind, 'owner'> {
  if (permissions.canManageOperators) return 'manager'
  if (permissions.canHaveAgenda) return 'member_operator'
  return 'receptionist'
}

export type RoleTag = 'Fixo' | 'Padrão' | 'Criado'

export function roleTag(role: Pick<OrgRole, 'baseKey'> | null): RoleTag {
  if (role === null) return 'Fixo'
  return role.baseKey === null ? 'Criado' : 'Padrão'
}

export function memberCountLabel(count: number): string {
  if (count === 0) return 'Nenhum membro'
  return count === 1 ? '1 membro' : `${count} membros`
}

export function roleSummary(permissions: MembershipPermissions, memberCount: number): string {
  return `${memberCountLabel(memberCount)} · ${grantedCount(permissions)} de ${PERMISSION_KEYS.length}`
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`
}

export function impactWarning(memberNames: readonly string[]): string | null {
  if (memberNames.length === 0) return null
  const shown = memberNames.slice(0, 3)
  const rest = memberNames.length - shown.length
  const list = rest > 0 ? `${shown.join(', ')} e mais ${rest}` : joinNames(shown)
  const subject = memberNames.length === 1 ? '1 membro' : `${memberNames.length} membros`
  return `Esta mudança vale para ${subject}: ${list}.`
}

export type RoleFormInput = {
  name: string
  description: string | null
  permissions: MembershipPermissions
}

export function parseRoleForm(formData: FormData): RoleFormInput | string {
  const rawName = formData.get('name')
  const name = (typeof rawName === 'string' ? rawName : '').trim().replace(/\s+/g, ' ')
  if (name.length === 0) return 'Informe o nome do cargo'
  if (name.length > ROLE_NAME_MAX) return `Use até ${ROLE_NAME_MAX} caracteres no nome`
  const rawDescription = formData.get('description')
  const description = (typeof rawDescription === 'string' ? rawDescription : '').trim()
  if (description.length > ROLE_DESCRIPTION_MAX) {
    return `Use até ${ROLE_DESCRIPTION_MAX} caracteres na descrição`
  }
  const granted = new Set(formData.getAll('permissions'))
  const permissions = MembershipPermissions.parse(
    Object.fromEntries(PERMISSION_KEYS.map((key) => [key, granted.has(key)])),
  )
  return { name, description: description || null, permissions }
}

const ROLE_ERRORS: Record<string, string> = {
  role_in_use: 'Este cargo tem membros. Mude o cargo deles antes de excluir.',
  default_role_undeletable: 'Cargos padrão não podem ser excluídos.',
  not_a_default_role: 'Só cargos padrão podem ser restaurados.',
  cannot_remove_own_team_access:
    'Você não pode tirar do seu próprio cargo a permissão de gerenciar a equipe.',
  cannot_change_owner: 'O cargo do dono não muda.',
  cannot_change_own_role: 'Você não pode mudar o próprio cargo.',
  role_not_found: 'Cargo não encontrado.',
  membership_not_found: 'Membro não encontrado.',
}

export function roleErrorMessage(error: { code?: string; message?: string }): string | null {
  if (error.code === '23505') return 'Já existe um cargo com esse nome.'
  return (error.message && ROLE_ERRORS[error.message]) || null
}
