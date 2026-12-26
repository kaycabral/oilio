import { listLivePublicPages } from '@/features/self-book/adapters/public-sitemap'
import { metadataBase } from '@/shared/metadata-base'
import { sitemapEntries } from '@/shared/seo/sitemap-entries'
import { logger } from '@cbrl/log'
import type { MetadataRoute } from 'next'
import { connection } from 'next/server'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection()
  const pages = await listLivePublicPages().catch((err: unknown) => {
    logger.warn('sitemap public pages unavailable', {
      scope: 'seo',
      error: err instanceof Error ? err.name : 'unknown',
    })
    return []
  })
  return sitemapEntries(metadataBase(), pages)
}
