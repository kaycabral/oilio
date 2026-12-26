import { metadataBase } from '@/shared/metadata-base'
import { crawlPolicy } from '@/shared/seo/crawl-policy'
import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return crawlPolicy(metadataBase())
}
