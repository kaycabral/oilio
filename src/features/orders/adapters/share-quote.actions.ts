'use server'

import { canAccessUnit, coverageOf, measureUnitOf } from '@/domain'
import { canOperateOpenOrder, loadOpenOrder } from '@/features/orders/adapters/order-write-helpers'
import { buildQuoteMessage, quotePath, type QuoteLine } from '@/features/orders/core/quote'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { getCustomerById } from '@/shared/org/customer-read'
import { requireOrgCtx } from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { resolveBaseUrl } from '@/shared/site-url'
import { normalizeBrazilMobile, whatsappShareUrl, whatsappUrl } from '@cbrl/br/phone'
import { withActionContext } from '@cbrl/log'
import { revalidatePath } from 'next/cache'
import { randomBytes } from 'node:crypto'

export type ShareQuoteResult =
  { ok: true; href: string; url: string; sentAt: string } | { ok: false; error: string }

async function ensureShareToken(orgId: string, orderId: string): Promise<string> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('orders')
      .select('share_token')
      .eq('org_id', orgId)
      .eq('id', orderId)
      .maybeSingle(),
  )
  return row?.share_token ?? randomBytes(18).toString('base64url')
}

/** @remarks Sends an open sale as a quote: keeps (or creates) its unguessable link, stamps when it was sent and returns the WhatsApp link with the quote in text — to the customer's mobile when there is one, otherwise to WhatsApp's contact picker. */
export const shareOrderQuote = withActionContext(
  async (orderId: string): Promise<ShareQuoteResult> => {
    const r = await requireOrgCtx()
    if (!r.ok) return { ok: false, error: r.error }
    const { membership } = r.ctx
    const orgId = membership.orgId

    const loaded = await loadOpenOrder(orgId, orderId)
    if (typeof loaded === 'string') return { ok: false, error: loaded }
    const { order } = loaded
    if (!canAccessUnit(membership, order.unitId) || !canOperateOpenOrder(membership, order.items)) {
      return { ok: false, error: 'Você não pode enviar esta venda' }
    }
    const lines: QuoteLine[] = order.items
      .filter((item) => coverageOf(item) === 'sale')
      .map((item) => ({
        name: item.name,
        quantity: item.quantity,
        measureUnit: measureUnitOf(item),
        unitPriceCents: item.unitPriceCents,
        labelTotalCents: item.labelTotalCents,
      }))
    if (lines.length === 0) return { ok: false, error: 'Adicione itens à venda antes de enviar' }

    const [token, org, customer, baseUrl] = await Promise.all([
      ensureShareToken(orgId, orderId),
      getOrg(orgId),
      order.customerId ? getCustomerById(orgId, order.customerId) : Promise.resolve(null),
      resolveBaseUrl(),
    ])
    const sentAt = new Date().toISOString()
    const db = await sessionDb()
    const updated = must(
      await db
        .from('orders')
        .update({ share_token: token, sent_at: sentAt })
        .eq('org_id', orgId)
        .eq('id', orderId)
        .eq('status', 'open')
        .select('id'),
    )
    if (updated.length === 0) return { ok: false, error: 'Venda já foi fechada ou cancelada' }

    const url = `${baseUrl}${quotePath(token)}`
    const message = buildQuoteMessage({
      storeName: org?.name ?? 'loja',
      number: order.number,
      lines,
      discountCents: order.discountCents,
      discountPercent: order.discountPercent ?? null,
      totalCents: order.totalCents,
      customerName: customer?.name ?? null,
      url,
    })
    const mobile = customer?.mobile ? normalizeBrazilMobile(customer.mobile) : null
    const href = (mobile ? whatsappUrl(mobile, message) : null) ?? whatsappShareUrl(message)
    revalidatePath('/orders', 'layout')
    return { ok: true, href, url, sentAt }
  },
)
