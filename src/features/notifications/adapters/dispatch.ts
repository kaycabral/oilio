import { renderNotificationTemplate, type NotificationTemplateVars } from '@/domain'
import { dispatchedNotification } from '@/features/notifications/adapters/mark'
import { getCustomerById } from '@/shared/org/customer-read'
import { getNotificationById } from '@/shared/org/notification-read'
import { whatsappUrl } from '@cbrl/br/phone'
import { isDispatchableType, resolveTemplateBody } from './message-templates'

export type DispatchResult = { ok: true; link: string } | { ok: false; error: string }

export async function dispatchNotificationWhatsapp(
  orgId: string,
  notificationId: string,
  _actorUid: string,
): Promise<DispatchResult> {
  const notif = await getNotificationById(orgId, notificationId)
  if (!notif) return { ok: false, error: 'Notificação não encontrada' }
  const type = typeof notif['type'] === 'string' ? notif['type'] : ''

  if (!isDispatchableType(type)) {
    return { ok: false, error: 'Esse tipo de notificação não envia mensagem ao cliente' }
  }
  const dispatchableType = type

  const customerId = typeof notif['customerId'] === 'string' ? notif['customerId'] : null
  if (!customerId) return { ok: false, error: 'Notificação sem cliente associado' }

  const customer = await getCustomerById(orgId, customerId)
  if (!customer) return { ok: false, error: 'Cliente não encontrado' }
  if (!customer.mobile) return { ok: false, error: 'Cliente sem WhatsApp cadastrado' }

  const body = await resolveTemplateBody(orgId, dispatchableType)

  const rawPayload = notif['payload']
  const payload: Record<string, unknown> =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? { ...rawPayload }
      : {}
  const vars: NotificationTemplateVars = {
    cliente_nome: customer.name,
    servico: typeof payload['servico'] === 'string' ? payload['servico'] : undefined,
    valor: typeof payload['valor'] === 'string' ? payload['valor'] : undefined,
    voucher_atual:
      typeof payload['voucher_atual'] === 'string' ? payload['voucher_atual'] : undefined,
  }

  const rendered = renderNotificationTemplate(body, vars)
  const link = whatsappUrl(customer.mobile, rendered)
  if (!link) return { ok: false, error: 'WhatsApp do cliente é inválido' }

  const result = await dispatchedNotification(orgId, notificationId, {
    channel: 'wa_link',
    templateBody: body,
  })
  if (!result.ok) return { ok: false, error: result.error }

  return { ok: true, link }
}
