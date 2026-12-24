import { z } from 'zod'

export const NotificationType = z.literal([
  'birthday',
  'subscription_expiring_tomorrow',
  'subscription_expired',
  'subscription_overdue_followup',
  'order_stale',
  'cash_register_open',
  'new_customer',
  'payment_failure',
  'certificate_expiring',
])
export type NotificationType = z.infer<typeof NotificationType>

export const NotificationSource = z.literal(['cron', 'event'])
export type NotificationSource = z.infer<typeof NotificationSource>

export const Notification = z.object({
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  type: NotificationType,
  customerId: z.string().nullable(),
  appointmentId: z.string().nullable(),
  subscriptionId: z.string().nullable(),
  payload: z.record(z.string(), z.unknown()),
  source: NotificationSource,
  eventKey: z.string(),
  createdAt: z.string().nullable(),
  readAt: z.string().nullable(),
  dispatchedAt: z.string().nullable(),
  dispatchedChannel: z.string().nullable(),
  dispatchedBody: z.string().nullable(),
  validUntil: z.string().nullable(),
  snoozedUntil: z.string().nullable(),
})
export type Notification = z.infer<typeof Notification>
