import { z } from 'zod'

export const Role = z.literal(['owner', 'manager', 'member_operator', 'receptionist'])
export type Role = z.infer<typeof Role>

export const ROLES: readonly Role[] = ['owner', 'manager', 'member_operator', 'receptionist']

export const Vertical = z.literal(['barbershop', 'auto_wash', 'auto_detailing', 'other'])
export type Vertical = z.infer<typeof Vertical>

export const VERTICALS: readonly Vertical[] = ['barbershop', 'auto_wash', 'auto_detailing', 'other']

export const OperationalStatus = z.literal(['incomplete', 'operational'])
export type OperationalStatus = z.infer<typeof OperationalStatus>

export const OPERATIONAL_STATUSES: readonly OperationalStatus[] = ['incomplete', 'operational']

export function isOperational(status: OperationalStatus): boolean {
  return status === 'operational'
}

export const MembershipStatus = z.literal(['active', 'invited', 'suspended', 'revoked'])
export type MembershipStatus = z.infer<typeof MembershipStatus>

export const InviteStatus = z.literal(['pending', 'accepted', 'expired', 'revoked'])
export type InviteStatus = z.infer<typeof InviteStatus>

export function canManageOrg(role: Role): boolean {
  return role === 'owner' || role === 'manager'
}

export function canInviteMembers(role: Role): boolean {
  return role === 'owner' || role === 'manager'
}
