import { expect, test } from './fixtures'

test.describe('Cookie de sessão inválido', () => {
  for (const path of ['/', '/pricing']) {
    test(`${path} abre normalmente e o cookie morto é descartado`, async ({
      context,
      page,
      baseURL,
    }) => {
      const url = new URL(baseURL ?? 'http://localhost:3005')
      await context.addCookies([
        { name: 'sb-oilio-auth-token', value: 'base64-bm90LWEtc2Vzc2lvbg', url: url.origin },
        { name: 'sb-oilio-auth-token-code-verifier', value: 'pkce', url: url.origin },
      ])

      const response = await page.goto(path)
      expect(response?.status()).toBe(200)
      await expect(page).toHaveURL(new URL(path, url.origin).toString())

      const names = (await context.cookies()).map((c) => c.name)
      expect(names).not.toContain('sb-oilio-auth-token')
      expect(names).toContain('sb-oilio-auth-token-code-verifier')
    })
  }
})
