import { describe, expect, it } from 'vitest'
import { llmsTxt } from './llms-txt'
import { sitemapEntries } from './sitemap-entries'

const site = new URL('https://oilio.example')

describe('sitemapEntries', () => {
  it('lists marketing pages, each org once and each live unit', () => {
    const urls = sitemapEntries(site, [
      { slug: 'ze', unitSlug: 'centro' },
      { slug: 'ze', unitSlug: 'aldeota' },
    ]).map((entry) => entry.url)
    expect(urls).toContain('https://oilio.example/pricing')
    expect(urls.filter((u) => u === 'https://oilio.example/ze')).toHaveLength(1)
    expect(urls).toContain('https://oilio.example/ze/aldeota')
    expect(urls.some((u) => u.includes('/dashboard'))).toBe(false)
  })
})

describe('llmsTxt', () => {
  it('summarizes the product, plans, FAQ and main links', () => {
    const text = llmsTxt(site, [{ question: 'Q?', answer: 'A.' }])
    expect(text.startsWith('# Oilio')).toBe(true)
    expect(text).toContain('Pro: R$ 149 por unidade/mês')
    expect(text).toContain('Grátis: R$ 0')
    expect(text).toContain('### Q?')
    expect(text).toContain('(https://oilio.example/pricing)')
  })
})
