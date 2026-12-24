import { z } from 'zod'

import type { NotificationType } from '@/domain/types/notification'

const NotificationTypeSchema = z.literal([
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
type _ProofNotificationType = [
  z.infer<typeof NotificationTypeSchema> extends NotificationType ? true : false,
  NotificationType extends z.infer<typeof NotificationTypeSchema> ? true : false,
]
const _proofNotificationType: _ProofNotificationType = [true, true]
void _proofNotificationType

export const MessageTemplate = z.object({
  id: z.string(),
  orgId: z.string(),
  type: NotificationTypeSchema,
  body: z.string(),
  enabled: z.boolean(),
  updatedAt: z.string(),
  lastActorUid: z.string().nullable(),
})
export type MessageTemplate = z.infer<typeof MessageTemplate>

export const DISPATCHABLE_NOTIFICATION_TYPES = [
  'birthday',
  'subscription_expiring_tomorrow',
  'subscription_expired',
  'subscription_overdue_followup',
  'new_customer',
] as const satisfies readonly NotificationType[]

export type DispatchableNotificationType = (typeof DISPATCHABLE_NOTIFICATION_TYPES)[number]

export function isDispatchableType(type: string): type is DispatchableNotificationType {
  return DISPATCHABLE_NOTIFICATION_TYPES.some((t) => t === type)
}

export const NOTIFICATION_TEMPLATE_PLACEHOLDERS = [
  '{cliente_nome}',
  '{servico}',
  '{valor}',
  '{voucher_atual}',
] as const

export const NotificationTemplateVars = z.object({
  cliente_nome: z.string().optional(),
  servico: z.string().optional(),
  valor: z.string().optional(),
  voucher_atual: z.string().optional(),
})
export type NotificationTemplateVars = z.infer<typeof NotificationTemplateVars>

export const DEFAULT_NOTIFICATION_TEMPLATES: Record<DispatchableNotificationType, string> = {
  birthday:
    'Olá {cliente_nome}! 🎉 Hoje é seu dia e a gente queria te desejar tudo de bom! Que tal comemorar com um {servico}? Te esperamos por aqui. 💈',
  subscription_expiring_tomorrow:
    'Oi {cliente_nome}, tudo bem? 💈 Sua assinatura vence amanhã. Renovando hoje você ganha {voucher_atual} 🤩 Bora garantir?',
  subscription_expired:
    'Olá {cliente_nome}! Sua assinatura venceu ontem. Quer renovar pra não perder seus horários? É só me responder por aqui que eu te ajudo. 🙌',
  subscription_overdue_followup:
    'Oi {cliente_nome}, senti sua falta por aqui! 💈 Sua assinatura está parada há alguns dias — bora reativar? Me chama que a gente resolve rapidinho.',
  new_customer:
    'Olá {cliente_nome}, seja muito bem-vindo(a)! 💈 Qualquer dúvida sobre horários ou serviços é só me chamar por aqui. Será um prazer te atender!',
}

export function defaultTemplateBody(type: DispatchableNotificationType): string {
  return DEFAULT_NOTIFICATION_TEMPLATES[type]
}

export function renderNotificationTemplate(body: string, vars: NotificationTemplateVars): string {
  const lookup = new Map(Object.entries(vars))
  return body.replace(/\{(\w+)\}/g, (_match, key: string) => lookup.get(key) ?? '')
}
