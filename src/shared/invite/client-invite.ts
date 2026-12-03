import { type Attribution, type AttributionIntent, attributionToSearchParams } from '@/domain'
import { normalizeBrazilMobile, whatsappUrl } from '@cbrl/br/phone'

export type BookingContext = {
  unitSlug: string
  serviceId: string
  memberOperationId: string
  startAtIso: string
}

export type CustomerClaim = {
  customerId: string
  token: string
}

export const CUSTOMER_CLAIM_ID_PARAM = 'customer'
export const CUSTOMER_CLAIM_TOKEN_PARAM = 'claim'

export type ClientInviteInput = {
  orgSlug: string
  intent: AttributionIntent
  attribution: Attribution
  unitSlug?: string
  booking?: BookingContext
  claim?: CustomerClaim
}

export function buildClientInvitePath(input: ClientInviteInput): string {
  const params = attributionToSearchParams(input.attribution)

  if (input.intent === 'booking' && input.booking) {
    const { unitSlug, serviceId, memberOperationId, startAtIso } = input.booking
    params.set('service', serviceId)
    params.set('memberOperation', memberOperationId)
    params.set('start', startAtIso)
    return `/${input.orgSlug}/${unitSlug}/book?${params.toString()}`
  }

  params.set('from', input.orgSlug)
  if (input.unitSlug) params.set('unit', input.unitSlug)
  if (input.claim) {
    params.set(CUSTOMER_CLAIM_ID_PARAM, input.claim.customerId)
    params.set(CUSTOMER_CLAIM_TOKEN_PARAM, input.claim.token)
  }
  return `/signup?${params.toString()}`
}

export function buildClientInviteUrl(baseUrl: string, input: ClientInviteInput): string {
  return `${baseUrl}${buildClientInvitePath(input)}`
}

export function buildClientInviteMessage(orgName: string, inviteUrl: string): string {
  return (
    `Olá! Aqui é da ${orgName}. ` +
    `Pra concluir seu cadastro e agendar, é só acessar: ${inviteUrl}`
  )
}

export type ClientInviteWhatsappResult =
  { ok: true; whatsapp: string; href: string; url: string } | { ok: false; error: string }

export function buildClientInviteWhatsapp(args: {
  rawPhone: string
  baseUrl: string
  orgName: string
  invite: ClientInviteInput
}): ClientInviteWhatsappResult {
  const whatsapp = normalizeBrazilMobile(args.rawPhone)
  if (!whatsapp) return { ok: false, error: 'Celular inválido' }
  const url = buildClientInviteUrl(args.baseUrl, args.invite)
  const message = buildClientInviteMessage(args.orgName, url)
  const href = whatsappUrl(whatsapp, message)
  if (!href) return { ok: false, error: 'Celular inválido' }
  return { ok: true, whatsapp, href, url }
}

export function readCustomerClaim(
  read: (key: string) => string | null | undefined,
): CustomerClaim | null {
  const customerId = read(CUSTOMER_CLAIM_ID_PARAM)?.trim() ?? ''
  const token = read(CUSTOMER_CLAIM_TOKEN_PARAM)?.trim() ?? ''
  if (customerId.length === 0 || token.length === 0) return null
  return { customerId, token }
}

export function readCustomerClaimFromPath(path: string | null | undefined): CustomerClaim | null {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return null
  const url = new URL(path, 'http://x')
  return readCustomerClaim((key) => url.searchParams.get(key))
}

export function stripCustomerClaim(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path
  const url = new URL(path, 'http://x')
  url.searchParams.delete(CUSTOMER_CLAIM_ID_PARAM)
  url.searchParams.delete(CUSTOMER_CLAIM_TOKEN_PARAM)
  const query = url.searchParams.toString()
  return `${url.pathname}${query ? `?${query}` : ''}`
}
