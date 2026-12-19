export type Device = 'mobile' | 'desktop' | 'other'

export type LeadQrDeps = {
  readonly whatsappNumber: string | undefined
  readonly fallbackUrl: string
  readonly storeName: (store: string) => Promise<string | null>
  readonly record: (scan: { store: string; device: Device }) => Promise<void>
}

const STORE = /^[a-z0-9-]{1,64}$/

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

export function leadMessage(store: string, name: string | null): string {
  const where = name ? `na nota da ${name}` : 'numa nota fiscal'
  return `Olá! Vi o Oilio ${where} e quero saber mais (ref: ${store})`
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
    const [name] = await Promise.all([
      deps.storeName(store).catch(() => null),
      deps.record({ store, device: deviceClass(userAgent) }).catch(() => undefined),
    ])
    if (!number) return siteUrl(deps.fallbackUrl, store)
    return `https://wa.me/${number}?text=${encodeURIComponent(leadMessage(store, name))}`
  }
}
