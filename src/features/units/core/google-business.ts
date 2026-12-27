export const GOOGLE_BUSINESS_WEBSITE_MAX_LENGTH = 500
export const GOOGLE_BUSINESS_DESCRIPTION_MAX_LENGTH = 750

/**
 * @remarks The Edge Function owns the Google app (client id and secret live
 * only in its secrets); the app just needs the Supabase URL it is served on.
 */
export function googleBusinessFunctionUrl(supabaseUrl: string | undefined): string | null {
  const base = supabaseUrl?.trim().replace(/\/+$/, '')
  if (!base) return null
  return `${base}/functions/v1/google-business`
}

/** @remarks The function redirects the browser to Google's consent screen carrying the one-use state. */
export function googleBusinessStartUrl(functionUrl: string, state: string): string {
  return `${functionUrl}/start?${new URLSearchParams({ state }).toString()}`
}

/** @remarks Anything but an explicit `{ configured: true }` keeps the section hidden. */
export function isGoogleBusinessConfigured(body: unknown): boolean {
  return (
    typeof body === 'object' && body !== null && 'configured' in body && body.configured === true
  )
}

export type GoogleBusinessProfileInput =
  { ok: true; websiteUri: string | null; description: string | null } | { ok: false; error: string }

/** @remarks Mirrors the `unit_google_business` CHECKs (20270204100000_google_business_profile.sql). */
export function parseGoogleBusinessProfile(
  rawWebsite: string,
  rawDescription: string,
): GoogleBusinessProfileInput {
  const description = rawDescription.trim()
  if (description.length > GOOGLE_BUSINESS_DESCRIPTION_MAX_LENGTH) {
    return { ok: false, error: 'A descrição pode ter até 750 caracteres.' }
  }
  const website = rawWebsite.trim()
  if (website.length === 0) {
    return { ok: true, websiteUri: null, description: description || null }
  }
  const candidate = /^[a-z]+:\/\//i.test(website) ? website : `https://${website}`
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return { ok: false, error: 'Informe o endereço completo do site.' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'O site precisa começar com https://.' }
  }
  const websiteUri = parsed.toString()
  if (websiteUri.length > GOOGLE_BUSINESS_WEBSITE_MAX_LENGTH || /\s/.test(websiteUri)) {
    return { ok: false, error: 'Endereço do site muito longo.' }
  }
  return { ok: true, websiteUri, description: description || null }
}

export type GoogleBusinessLocation = { name: string; title: string }

export function googleBusinessLocations(value: unknown): GoogleBusinessLocation[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return []
    const name: unknown = Reflect.get(item, 'name')
    const title: unknown = Reflect.get(item, 'title')
    return typeof name === 'string' && /^locations\/[0-9]+$/.test(name)
      ? [{ name, title: typeof title === 'string' && title ? title : name }]
      : []
  })
}
