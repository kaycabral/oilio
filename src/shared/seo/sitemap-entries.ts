import type { MetadataRoute } from 'next'

export type PublicPagePath = { slug: string; unitSlug: string }

const MARKETING_PAGES: readonly { path: string; priority: number }[] = [
  { path: '/', priority: 1 },
  { path: '/pricing', priority: 0.9 },
  { path: '/signup/business', priority: 0.6 },
  { path: '/privacy', priority: 0.2 },
  { path: '/terms', priority: 0.2 },
]

export function sitemapEntries(
  siteUrl: URL,
  pages: readonly PublicPagePath[],
): MetadataRoute.Sitemap {
  const url = (path: string) => new URL(path, siteUrl).toString()
  const orgSlugs = [...new Set(pages.map((page) => page.slug))]
  return [
    ...MARKETING_PAGES.map((page) => ({
      url: url(page.path),
      changeFrequency: 'weekly' as const,
      priority: page.priority,
    })),
    ...orgSlugs.map((slug) => ({
      url: url(`/${slug}`),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...pages.map((page) => ({
      url: url(`/${page.slug}/${page.unitSlug}`),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
  ]
}
