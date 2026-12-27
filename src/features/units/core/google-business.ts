export const GOOGLE_BUSINESS_SCOPE = 'https://www.googleapis.com/auth/business.manage'
export const GOOGLE_BUSINESS_WEBSITE_MAX_LENGTH = 500
export const GOOGLE_BUSINESS_DESCRIPTION_MAX_LENGTH = 750

export type GoogleBusinessConfig = { clientId: string; redirectUri: string }

/**
 * @remarks The feature is inert until the Google app exists: without the
 * client id (and the Supabase URL the callback lives on) the section is hidden.
 */
export function googleBusinessConfig(env: {
  clientId: string | undefined
  redirectUri: string | undefined
  supabaseUrl: string | undefined
}): GoogleBusinessConfig | null {
  const clientId = env.clientId?.trim()
  if (!clientId) return null
  const explicit = env.redirectUri?.trim()
  if (explicit) return { clientId, redirectUri: explicit }
  const base = env.supabaseUrl?.trim().replace(/\/+$/, '')
  if (!base) return null
  return { clientId, redirectUri: `${base}/functions/v1/google-business/callback` }
}

/** @remarks Offline access with forced consent, so Google always hands over a refresh token. */
export function googleBusinessAuthorizeUrl(config: GoogleBusinessConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: GOOGLE_BUSINESS_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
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
