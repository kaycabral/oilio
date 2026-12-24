import { assertEquals } from '@std/assert'
import { danfeOptions, logoPath, receiptLogoPath, toDataUri } from './brand.ts'

Deno.test('logoPath accepts only this org logo in the org-logos bucket', () => {
  const base = 'https://p.supabase.co/storage/v1/object/public/org-logos/'
  assertEquals(logoPath(`${base}org-1/logo-1.webp`, 'org-1'), 'org-1/logo-1.webp')
  assertEquals(logoPath(`${base}org-2/logo-1.webp`, 'org-1'), null)
  assertEquals(logoPath(`${base}org-1/../org-2/x.webp`, 'org-1'), null)
  assertEquals(logoPath('https://example.com/logo.png', 'org-1'), null)
  assertEquals(logoPath(null, 'org-1'), null)
})

Deno.test('receiptLogoPath prefers the receipt logo and falls back to the public one', () => {
  const base = 'https://p.supabase.co/storage/v1/object/public/org-logos/'
  assertEquals(
    receiptLogoPath(
      { logoUrl: `${base}org-1/logo-1.webp`, receiptLogoUrl: `${base}org-1/receipt-2.png` },
      'org-1',
    ),
    'org-1/receipt-2.png',
  )
  assertEquals(
    receiptLogoPath({ logoUrl: `${base}org-1/logo-1.webp`, receiptLogoUrl: null }, 'org-1'),
    'org-1/logo-1.webp',
  )
  assertEquals(receiptLogoPath(null, 'org-1'), null)
})

Deno.test('toDataUri encodes allowed images and refuses the rest', () => {
  assertEquals(toDataUri('image/png', new Uint8Array([1, 2, 3])), 'data:image/png;base64,AQID')
  assertEquals(toDataUri('image/svg+xml', new Uint8Array([1])), null)
  assertEquals(toDataUri('image/png', new Uint8Array(0)), null)
  assertEquals(toDataUri('image/png', new Uint8Array(256 * 1024 + 1)), null)
})

Deno.test('danfeOptions adds the issuer logo only when there is one', () => {
  assertEquals(danfeOptions(undefined).logo, undefined)
  assertEquals(
    danfeOptions({ logo: { src: 'data:image/png;base64,AQID', alt: 'Loja' } }).logo?.alt,
    'Loja',
  )
})

Deno.test('danfeOptions adds the lead QR Code for a valid store slug', () => {
  assertEquals(danfeOptions(undefined).promo, undefined)
  assertEquals(
    danfeOptions({ slug: 'tj-ferragem' }).promo?.url,
    'https://oilio.com.br/n/tj-ferragem',
  )
  assertEquals(danfeOptions({ slug: 'Bad Slug' }).promo, undefined)
})

Deno.test('the lead QR carries the fiscal document reference', () => {
  assertEquals(
    danfeOptions({ slug: 'tj-ferragem' }, 'doc_123').promo?.url,
    'https://oilio.com.br/n/tj-ferragem?d=doc_123',
  )
  assertEquals(
    danfeOptions({ slug: 'tj-ferragem' }, 'bad id/../x').promo?.url,
    'https://oilio.com.br/n/tj-ferragem',
  )
})
