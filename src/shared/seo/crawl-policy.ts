import type { MetadataRoute } from 'next'

const PRIVATE_SEGMENTS: readonly string[] = [
  'agenda',
  'api',
  'auth',
  'catalog',
  'copilot',
  'customers',
  'dashboard',
  'finance',
  'invites',
  'login',
  'me',
  'notifications',
  'onboarding',
  'orders',
  'plans',
  'pos',
  'q',
  'reports',
  'select-unit',
  'start',
  'subscriptions',
]

export const PRIVATE_PATHS: readonly string[] = [
  ...PRIVATE_SEGMENTS.flatMap((segment) => [`/${segment}$`, `/${segment}/`]),
  '/*/*/book',
  '/*/*/availability',
]

export const MARKETING_PATHS: readonly string[] = [
  '/$',
  '/pricing',
  '/privacy',
  '/terms',
  '/llms.txt',
]

export const AI_ANSWER_CRAWLERS: readonly string[] = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
]

export const AI_TRAINING_CRAWLERS: readonly string[] = [
  'GPTBot',
  'ClaudeBot',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
  'meta-externalagent',
  'Bytespider',
]

export function crawlPolicy(siteUrl: URL): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: [...PRIVATE_PATHS] },
      { userAgent: [...AI_ANSWER_CRAWLERS], allow: '/', disallow: [...PRIVATE_PATHS] },
      { userAgent: [...AI_TRAINING_CRAWLERS], allow: [...MARKETING_PATHS], disallow: '/' },
    ],
    sitemap: new URL('/sitemap.xml', siteUrl).toString(),
    host: siteUrl.origin,
  }
}
