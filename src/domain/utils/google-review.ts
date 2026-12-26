export const GOOGLE_REVIEW_URL_MAX_LENGTH = 500

/** @remarks Mirrors the `units_google_review_url_valid` CHECK (20270126100000_unit_google_review_url.sql). */
const GOOGLE_REVIEW_URL_PATTERN =
  /^https:\/\/(g\.page|maps\.app\.goo\.gl|goo\.gl|((www|search|maps|business)\.)?google\.com(\.br)?)\/\S*$/

export type GoogleReviewUrlResult = { ok: true; url: string | null } | { ok: false; error: string }

export function parseGoogleReviewUrl(raw: string): GoogleReviewUrlResult {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { ok: true, url: null }
  const candidate = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return { ok: false, error: 'Cole o link completo de avaliação do Google.' }
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'O link precisa começar com https://.' }
  }
  const url = parsed.toString()
  if (url.length > GOOGLE_REVIEW_URL_MAX_LENGTH) {
    return { ok: false, error: 'Link muito longo. Use o link curto que o Google gera.' }
  }
  if (!GOOGLE_REVIEW_URL_PATTERN.test(url)) {
    return { ok: false, error: 'Use um link do Google (g.page, maps.app.goo.gl ou google.com).' }
  }
  return { ok: true, url }
}

function firstName(name: string | null): string | null {
  const first = name?.trim().split(/\s+/)[0]
  return first && first.length > 0 ? first : null
}

export function buildGoogleReviewMessage(input: {
  customerName: string | null
  businessName: string
  reviewUrl: string
}): string {
  const name = firstName(input.customerName)
  const greeting = name ? `Oi, ${name}!` : 'Oi!'
  return `${greeting} Obrigado pela visita em ${input.businessName}. Se puder, conte como foi no Google, leva menos de um minuto e ajuda muito: ${input.reviewUrl}`
}
