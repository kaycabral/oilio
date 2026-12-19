import { assertEquals } from '@std/assert'
import type { Device, LeadQrDeps } from './lead_qr.ts'
import {
  createLeadQr,
  deviceClass,
  leadMessage,
  parseStore,
  siteUrl,
  whatsappNumber,
} from './lead_qr.ts'

function setup(overrides: Partial<LeadQrDeps> = {}) {
  const scans: { store: string; device: Device }[] = []
  const leadQr = createLeadQr({
    whatsappNumber: '+55 92 98489-6424',
    fallbackUrl: 'https://oilio.com.br',
    storeName: (store) => Promise.resolve(store === 'tj-ferragem' ? 'TJ Ferragem' : null),
    record: (scan) => {
      scans.push(scan)
      return Promise.resolve()
    },
    ...overrides,
  })
  return { leadQr, scans }
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'

Deno.test('opens WhatsApp with the store name and records the scan', async () => {
  const { leadQr, scans } = setup()
  const location = await leadQr(new URL('https://x/functions/v1/lead-qr?store=tj-ferragem'), IPHONE)
  assertEquals(
    location,
    `https://wa.me/5592984896424?text=${encodeURIComponent('Olá! Vi o Oilio na nota da TJ Ferragem e quero saber mais (ref: tj-ferragem)')}`,
  )
  assertEquals(scans, [{ store: 'tj-ferragem', device: 'mobile' }])
})

Deno.test('unknown store falls back to a generic message', async () => {
  const { leadQr } = setup()
  const location = await leadQr(new URL('https://x/?store=nope'), null)
  assertEquals(new URL(location).searchParams.get('text'), leadMessage('nope', null))
})

Deno.test('lookup or record failures still redirect', async () => {
  const { leadQr } = setup({
    storeName: () => Promise.reject(new Error('x')),
    record: () => Promise.reject(new Error('y')),
  })
  const location = await leadQr(new URL('https://x/?store=a'), null)
  assertEquals(location.startsWith('https://wa.me/5592984896424?text='), true)
})

Deno.test('invalid store goes to the site without recording', async () => {
  const { leadQr, scans } = setup()
  assertEquals(
    await leadQr(new URL('https://x/?store=TJ_Ferragem'), IPHONE),
    siteUrl('https://oilio.com.br', null),
  )
  assertEquals(scans, [])
})

Deno.test('without a WhatsApp number it goes to the site with UTMs', async () => {
  const { leadQr, scans } = setup({ whatsappNumber: undefined })
  assertEquals(
    await leadQr(new URL('https://x/?store=tj-ferragem'), null),
    'https://oilio.com.br/?utm_source=nfce&utm_medium=qr&utm_campaign=danfe&utm_content=tj-ferragem',
  )
  assertEquals(scans.length, 1)
})

Deno.test('parseStore and whatsappNumber validate their input', () => {
  assertEquals(parseStore(null), null)
  assertEquals(parseStore('a'.repeat(65)), null)
  assertEquals(parseStore('loja-1'), 'loja-1')
  assertEquals(whatsappNumber('5592984896424'), '5592984896424')
  assertEquals(whatsappNumber('123'), null)
  assertEquals(whatsappNumber('0592984896424'), null)
})

Deno.test('deviceClass keeps only a coarse class', () => {
  assertEquals(deviceClass(IPHONE), 'mobile')
  assertEquals(deviceClass('Mozilla/5.0 (Linux; Android 14) Mobile'), 'mobile')
  assertEquals(deviceClass('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop')
  assertEquals(deviceClass('WhatsApp/2.23 preview bot'), 'other')
  assertEquals(deviceClass('curl/8'), 'other')
  assertEquals(deviceClass(null), 'other')
})
