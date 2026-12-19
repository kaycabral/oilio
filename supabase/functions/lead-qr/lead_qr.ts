export type Device = 'mobile' | 'desktop' | 'other'

export type LeadQrDeps = {
  readonly whatsappNumber: string | undefined
  readonly fallbackUrl: string
  readonly record: (scan: Scan) => Promise<string | null>
}

export type Scan = {
  readonly store: string
  readonly documentId: string | null
  readonly source: string
  readonly medium: string
  readonly campaign: string
  readonly device: Device
}

const STORE = /^[a-z0-9-]{1,64}$/
const DOCUMENT = /^[A-Za-z0-9_-]{1,64}$/
const TAG = /^[a-z0-9_-]{1,32}$/

export function parseDocument(value: string | null): string | null {
  return value && DOCUMENT.test(value) ? value : null
}

export function parseTag(value: string | null, fallback: string): string {
  const tag = value?.trim().toLowerCase() ?? ''
  return TAG.test(tag) ? tag : fallback
}

export function scanOf(url: URL, store: string, userAgent: string | null): Scan {
  const params = url.searchParams
  return {
    store,
    documentId: parseDocument(params.get('d')),
    source: parseTag(params.get('utm_source'), 'nfce'),
    medium: parseTag(params.get('utm_medium'), 'qr'),
    campaign: parseTag(params.get('utm_campaign'), 'danfe'),
    device: deviceClass(userAgent),
  }
}

export function parseStore(value: string | null): string | null {
  return value && STORE.test(value) ? value : null
}

export function deviceClass(userAgent: string | null): Device {
  if (!userAgent) return 'other'
  if (/bot|crawl|spider|preview/i.test(userAgent)) return 'other'
  if (/mobi|android|iphone|ipad|ipod/i.test(userAgent)) return 'mobile'
  if (/windows|macintosh|x11|linux|cros/i.test(userAgent)) return 'desktop'
  return 'other'
}

export function leadMessage(name: string | null): string {
  const where = name ? `na nota da ${name}` : 'numa nota fiscal'
  return `Olá! Vi o Oilio ${where} e quero saber mais`
}

export function siteUrl(base: string, store: string | null): string {
  const url = new URL('/', base)
  url.searchParams.set('utm_source', 'nfce')
  url.searchParams.set('utm_medium', 'qr')
  url.searchParams.set('utm_campaign', 'danfe')
  if (store) url.searchParams.set('utm_content', store)
  return url.toString()
}

export function whatsappNumber(value: string | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '')
  return /^[1-9][0-9]{9,14}$/.test(digits) ? digits : null
}

export function createLeadQr(deps: LeadQrDeps) {
  return async (url: URL, userAgent: string | null): Promise<string> => {
    const store = parseStore(url.searchParams.get('store'))
    const number = whatsappNumber(deps.whatsappNumber)
    if (!store) return siteUrl(deps.fallbackUrl, null)
    const name = await deps.record(scanOf(url, store, userAgent)).catch(() => null)
    if (!number) return siteUrl(deps.fallbackUrl, store)
    return `https://wa.me/${number}?text=${encodeURIComponent(leadMessage(name))}`
  }
}
