import { assertEquals } from '@std/assert'
import type { LeadQrDeps, Scan } from './lead_qr.ts'
import {
  createLeadQr,
  deviceClass,
  leadMessage,
  parseDocument,
  parseStore,
  parseTag,
  siteUrl,
  whatsappNumber,
} from './lead_qr.ts'

function setup(overrides: Partial<LeadQrDeps> = {}) {
  const scans: Scan[] = []
  const leadQr = createLeadQr({
    whatsappNumber: '+55 92 98489-6424',
    fallbackUrl: 'https://oilio.com.br',
    record: (scan) => {
      scans.push(scan)
      return Promise.resolve(scan.store === 'tj-ferragem' ? 'TJ Ferragem' : null)
    },
    ...overrides,
  })
  return { leadQr, scans }
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'
const WHATSAPP = 'https://wa.me/5592984896424?text='

Deno.test('opens WhatsApp with the store name and records the scan with its note', async () => {
  const { leadQr, scans } = setup()
  const location = await leadQr(
    new URL('https://x/functions/v1/lead-qr?store=tj-ferragem&d=0b7c-doc_1'),
    IPHONE,
  )
  assertEquals(
    location,
    `${WHATSAPP}${encodeURIComponent('Olá! Vi o Oilio na nota da TJ Ferragem e quero saber mais')}`,
  )
  assertEquals(scans, [
    {
      store: 'tj-ferragem',
      documentId: '0b7c-doc_1',
      source: 'nfce',
      medium: 'qr',
      campaign: 'danfe',
      device: 'mobile',
    },
  ])
})

Deno.test('old QRs without a note and utm overrides are recorded', async () => {
  const { leadQr, scans } = setup()
  await leadQr(
    new URL(
      'https://x/?store=tj-ferragem&utm_source=Flyer&utm_medium=x%20y&utm_campaign=natal_2026',
    ),
    null,
  )
  assertEquals(scans[0], {
    store: 'tj-ferragem',
    documentId: null,
    source: 'flyer',
    medium: 'qr',
    campaign: 'natal_2026',
    device: 'other',
  })
})

Deno.test('unknown store falls back to a generic message', async () => {
  const { leadQr } = setup()
  const location = await leadQr(new URL('https://x/?store=nope'), null)
  assertEquals(new URL(location).searchParams.get('text'), leadMessage(null))
  assertEquals(leadMessage(null), 'Olá! Vi o Oilio numa nota fiscal e quero saber mais')
})

Deno.test('a failed record still redirects', async () => {
  const { leadQr } = setup({ record: () => Promise.reject(new Error('y')) })
  const location = await leadQr(new URL('https://x/?store=a'), null)
  assertEquals(location.startsWith(WHATSAPP), true)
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

Deno.test('parsers validate their input', () => {
  assertEquals(parseStore(null), null)
  assertEquals(parseStore('a'.repeat(65)), null)
  assertEquals(parseStore('loja-1'), 'loja-1')
  assertEquals(parseDocument('../etc'), null)
  assertEquals(parseDocument('a'.repeat(65)), null)
  assertEquals(parseTag('a'.repeat(33), 'nfce'), 'nfce')
  assertEquals(parseTag(null, 'qr'), 'qr')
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
