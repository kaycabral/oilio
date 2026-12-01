import { Schema } from 'effect'

export const NotificationType = Schema.Literals([
  'birthday',
  'subscription_expiring_tomorrow',
  'subscription_expired',
  'subscription_overdue_followup',
  'order_stale',
  'cash_register_open',
  'new_customer',
  'payment_failure',
])
export type NotificationType = typeof NotificationType.Type

export const NotificationSource = Schema.Literals(['cron', 'event'])
export type NotificationSource = typeof NotificationSource.Type

export const Notification = Schema.Struct({
  id: Schema.String,
  orgId: Schema.String,
  unitId: Schema.String,
  type: NotificationType,
  customerId: Schema.NullOr(Schema.String),
  appointmentId: Schema.NullOr(Schema.String),
  subscriptionId: Schema.NullOr(Schema.String),
  payload: Schema.Record(Schema.String, Schema.Unknown),
  source: NotificationSource,
  eventKey: Schema.String,
  createdAt: Schema.NullOr(Schema.String),
  readAt: Schema.NullOr(Schema.String),
  dispatchedAt: Schema.NullOr(Schema.String),
  dispatchedChannel: Schema.NullOr(Schema.String),
  dispatchedBody: Schema.NullOr(Schema.String),
  validUntil: Schema.NullOr(Schema.String),
  snoozedUntil: Schema.NullOr(Schema.String),
})
export type Notification = typeof Notification.Type
