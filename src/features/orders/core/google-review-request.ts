import { buildGoogleReviewMessage } from '@/domain'
import { normalizeBrazilMobile, whatsappShareUrl, whatsappUrl } from '@cbrl/br/phone'

export type GoogleReviewRequest = { href: string; toCustomer: boolean }

/** @remarks The WhatsApp link asking for a Google review: straight to the customer's mobile when there is one, otherwise WhatsApp's contact picker. */
export function googleReviewRequest(input: {
  reviewUrl: string | null
  businessName: string
  customerName: string | null
  customerMobile: string | null
}): GoogleReviewRequest | null {
  if (!input.reviewUrl) return null
  const message = buildGoogleReviewMessage({
    customerName: input.customerName,
    businessName: input.businessName,
    reviewUrl: input.reviewUrl,
  })
  const mobile = input.customerMobile ? normalizeBrazilMobile(input.customerMobile) : null
  const direct = mobile ? whatsappUrl(mobile, message) : null
  return direct
    ? { href: direct, toCustomer: true }
    : { href: whatsappShareUrl(message), toCustomer: false }
}
