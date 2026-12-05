import { z } from 'zod'
import { expect, test } from './fixtures'
import { parseJson } from './helpers/rest-json'

const ManifestIconSchema = z.object({
  src: z.string(),
  sizes: z.string(),
  purpose: z.string(),
})
const ManifestSchema = z.object({
  name: z.string(),
  display: z.string(),
  start_url: z.string(),
  icons: z.array(ManifestIconSchema),
})
const decodeManifest = (value: unknown) => ManifestSchema.parse(value)

test.describe('PWA — instalável (manifest + ícones + metadata)', () => {
  test('/manifest.webmanifest serve um manifest standalone válido @critical', async ({ page }) => {
    const res = await page.request.get('/manifest.webmanifest')
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain('manifest')

    const manifest = parseJson(await res.text(), decodeManifest)
    expect(manifest.name).toBe('Oilio')
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBe('/start?source=pwa')
    expect(manifest.icons).toContainEqual(
      expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
    )
  })

  test('os ícones referenciados pelo manifest existem @critical', async ({ page }) => {
    const res = await page.request.get('/manifest.webmanifest')
    const manifest = parseJson(await res.text(), decodeManifest)

    for (const icon of manifest.icons) {
      const iconRes = await page.request.get(icon.src)
      expect(iconRes.status(), `${icon.src} deve existir`).toBe(200)
      expect(iconRes.headers()['content-type']).toContain('image/png')
    }
  })

  test('o <head> liga o manifest + theme-color + apple touch icon @critical', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1)
    await expect(page.locator('meta[name="theme-color"]').first()).toHaveCount(1)
    await expect(page.locator('link[rel="apple-touch-icon"]')).not.toHaveCount(0)
  })
})
