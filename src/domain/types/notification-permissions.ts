import type { NotificationType } from '@/domain/types/notification'
import { canManageOrg, type AccessKind } from './enums'

export const MANAGER_ONLY_NOTIFICATION_TYPES = [
  'cash_register_open',
  'payment_failure',
  'certificate_expiring',
] as const satisfies readonly NotificationType[]

function isManagerOnlyType(type: string): boolean {
  return (MANAGER_ONLY_NOTIFICATION_TYPES as readonly string[]).includes(type)
}

export function canRoleSeeNotificationType(role: AccessKind, type: string): boolean {
  if (isManagerOnlyType(type)) return canManageOrg(role)
  return true
}

const ALL_NOTIFICATION_TYPES = [
  'birthday',
  'subscription_expiring_tomorrow',
  'subscription_expired',
  'subscription_overdue_followup',
  'order_stale',
  'cash_register_open',
  'new_customer',
  'payment_failure',
  'certificate_expiring',
] as const satisfies readonly NotificationType[]

export function allowedNotificationTypesForRole(role: AccessKind): NotificationType[] {
  return ALL_NOTIFICATION_TYPES.filter((t) => canRoleSeeNotificationType(role, t))
}

export const ALWAYS_ON_NOTIFICATION_TYPES = [
  'certificate_expiring',
] as const satisfies readonly NotificationType[]

function isAlwaysOnType(type: string): boolean {
  return (ALWAYS_ON_NOTIFICATION_TYPES as readonly string[]).includes(type)
}

export function visibleNotificationTypesForRole(
  role: AccessKind,
  notificationsEnabled: boolean,
): NotificationType[] {
  const allowed = allowedNotificationTypesForRole(role)
  return notificationsEnabled ? allowed : allowed.filter(isAlwaysOnType)
}
