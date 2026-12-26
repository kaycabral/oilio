import { expect, test } from '../fixtures'
import { seedService } from '../helpers/session'
import { orgSlug } from '../pages'

function parseJsonLd(text: string | null): Record<string, unknown> {
  const value: unknown = JSON.parse(text ?? '{}')
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {}
}

test.describe('GEO — páginas citáveis por buscadores de IA', () => {
  test('robots.txt separa busca de treino e fecha a área logada', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text()
    expect(robots).toContain('User-Agent: OAI-SearchBot')
    expect(robots).toContain('User-Agent: GPTBot')
    expect(robots).toContain('Disallow: /dashboard$')
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/)
  })

  test('llms.txt resume o produto e os planos', async ({ request }) => {
    const response = await request.get('/llms.txt')
    expect(response.ok()).toBe(true)
    const text = await response.text()
    expect(text.startsWith('# Oilio')).toBe(true)
    expect(text).toContain('## Planos')
  })

  test('preços publicam SoftwareApplication e FAQPage', async ({ page }) => {
    await page.goto('/pricing')
    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents()
    const types = blocks.map((block) => String(parseJsonLd(block)['@type']))
    expect(types).toEqual(expect.arrayContaining(['SoftwareApplication', 'FAQPage']))
  })

  test.describe('página da unidade', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 1 } })

    test('publica LocalBusiness e entra no sitemap', async ({ org, page, request }) => {
      await seedService(org.orgId, {
        name: 'Corte GEO',
        durationMinutes: 30,
        priceCents: 5000,
        publicVisible: true,
        unitId: org.unitIds[0],
      })
      const slug = orgSlug(org.orgId)

      await page.goto(`/${slug}/unidade-1`)
      const block = await page.locator('script[type="application/ld+json"]').first().textContent()
      const data = parseJsonLd(block)
      expect(data['@type']).toBe('LocalBusiness')
      expect(JSON.stringify(data.makesOffer)).toContain('Corte GEO')
      expect(data).not.toHaveProperty('telephone')

      const sitemap = await (await request.get('/sitemap.xml')).text()
      expect(sitemap).toContain(`/${slug}/unidade-1</loc>`)
    })
  })
})
