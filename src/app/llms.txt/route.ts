import { PRICING_FAQ } from '@/components/pricing/PricingFaq'
import { metadataBase } from '@/shared/metadata-base'
import { llmsTxt } from '@/shared/seo/llms-txt'

export function GET(): Response {
  return new Response(llmsTxt(metadataBase(), PRICING_FAQ), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
