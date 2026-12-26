import { describe, expect, it } from 'vitest'
import { AI_TRAINING_CRAWLERS, crawlPolicy, PRIVATE_PATHS } from './crawl-policy'

const site = new URL('https://oilio.example')

describe('crawlPolicy', () => {
  it('keeps every crawler out of the signed-in area', () => {
    const policy = crawlPolicy(site)
    const rules = Array.isArray(policy.rules) ? policy.rules : [policy.rules]
    for (const rule of rules.slice(0, 2)) {
      expect(rule.disallow).toEqual(
        expect.arrayContaining(['/dashboard$', '/me$', '/me/', '/orders/']),
      )
    }
    expect(PRIVATE_PATHS).toContain('/*/*/book')
    expect(PRIVATE_PATHS).not.toContain('/me')
  })

  it('lets training crawlers read only the marketing pages', () => {
    const policy = crawlPolicy(site)
    const rules = Array.isArray(policy.rules) ? policy.rules : [policy.rules]
    const training = rules.find((r) => Array.isArray(r.userAgent) && r.userAgent.includes('GPTBot'))
    expect(training?.disallow).toBe('/')
    expect(training?.allow).toContain('/pricing')
    expect(AI_TRAINING_CRAWLERS).toContain('ClaudeBot')
  })

  it('points to the sitemap of the site', () => {
    expect(crawlPolicy(site).sitemap).toBe('https://oilio.example/sitemap.xml')
  })
})
