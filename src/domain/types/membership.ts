import { z } from 'zod'

import { AccessKind, MembershipStatus } from './enums'

export const MembershipPermissions = z.object({
  canHaveAgenda: z.boolean(),
  canManageOwnAgenda: z.boolean(),
  canCreateAppointment: z.boolean(),
  canCancelAppointment: z.boolean(),
  canManageCustomers: z.boolean(),
  canManageOperators: z.boolean(),
  canManageCatalog: z.boolean(),
  canViewFinancials: z.boolean(),
  canManagePlans: z.boolean(),
  canManageSubscriptions: z.boolean(),
  canManageBilling: z.boolean().default(false),
  canBeBooked: z.boolean(),
  canEarnCommission: z.boolean(),
  canCharge: z.boolean().default(false),
  canVoidSales: z.boolean().default(false),
})
export type MembershipPermissions = z.infer<typeof MembershipPermissions>

export const MembershipFields = {
  id: z.string(),
  orgId: z.string(),
  userId: z.string(),
  accessKind: AccessKind,
  status: MembershipStatus,
  invitedBy: z.string().nullable(),
  joinedAt: z.string(),
  updatedAt: z.string(),
  accessUnitIds: z.array(z.string()).nullable(),
  permissions: MembershipPermissions,
} as const

export const Membership = z.object(MembershipFields)
export type Membership = z.infer<typeof Membership>

export function membershipDocId(orgId: string, userId: string): string {
  return `${orgId}_${userId}`
}

export function operatesCrossUnit(membership: Membership): boolean {
  return membership.permissions.canManageOperators && membership.accessUnitIds === null
}

export function canAccessUnit(membership: Membership, unitId: string): boolean {
  if (membership.accessKind === 'owner' || membership.accessUnitIds === null) return true
  return membership.accessUnitIds.includes(unitId)
}

export function roleDescription(role: AccessKind): string {
  switch (role) {
    case 'owner':
      return 'Acesso total: gerencia equipe, serviços, finanças e configurações do negócio.'
    case 'manager':
      return 'Faz tudo o que o dono faz, menos excluir a conta ou a empresa.'
    case 'member_operator':
      return 'Tem agenda própria e gerencia os próprios atendimentos.'
    case 'receptionist':
      return 'Agenda e cancela atendimentos e gerencia clientes — sem acesso a finanças.'
  }
}

export function roleLabel(role: AccessKind): string {
  switch (role) {
    case 'owner':
      return 'Dono'
    case 'manager':
      return 'Gerente'
    case 'member_operator':
      return 'Profissional'
    case 'receptionist':
      return 'Recepção'
  }
}

export function defaultPermissionsForRole(role: AccessKind): MembershipPermissions {
  switch (role) {
    case 'owner':
      return {
        canHaveAgenda: false,
        canManageOwnAgenda: false,
        canCreateAppointment: true,
        canCancelAppointment: true,
        canManageCustomers: true,
        canManageOperators: true,
        canManageCatalog: true,
        canViewFinancials: true,
        canManagePlans: true,
        canManageSubscriptions: true,
        canManageBilling: true,
        canBeBooked: false,
        canEarnCommission: false,
        canCharge: true,
        canVoidSales: true,
      }
    case 'manager':
      return {
        canHaveAgenda: false,
        canManageOwnAgenda: false,
        canCreateAppointment: true,
        canCancelAppointment: true,
        canManageCustomers: true,
        canManageOperators: true,
        canManageCatalog: true,
        canViewFinancials: true,
        canManagePlans: true,
        canManageSubscriptions: true,
        canManageBilling: true,
        canBeBooked: false,
        canEarnCommission: false,
        canCharge: true,
        canVoidSales: true,
      }
    case 'member_operator':
      return {
        canHaveAgenda: true,
        canManageOwnAgenda: true,
        canCreateAppointment: true,
        canCancelAppointment: true,
        canManageCustomers: false,
        canManageOperators: false,
        canManageCatalog: false,
        canViewFinancials: false,
        canManagePlans: false,
        canManageSubscriptions: false,
        canManageBilling: false,
        canBeBooked: true,
        canEarnCommission: true,
        canCharge: false,
        canVoidSales: false,
      }
    case 'receptionist':
      return {
        canHaveAgenda: false,
        canManageOwnAgenda: false,
        canCreateAppointment: true,
        canCancelAppointment: true,
        canManageCustomers: true,
        canManageOperators: false,
        canManageCatalog: false,
        canViewFinancials: false,
        canManagePlans: false,
        canManageSubscriptions: false,
        canManageBilling: false,
        canBeBooked: false,
        canEarnCommission: false,
        canCharge: false,
        canVoidSales: false,
      }
  }
}

export function withRoleDefaultedPermissions(
  accessKind: AccessKind,
  permissions: unknown,
): MembershipPermissions {
  const persisted = typeof permissions === 'object' && permissions !== null ? permissions : {}
  return { ...defaultPermissionsForRole(accessKind), ...persisted }
}
