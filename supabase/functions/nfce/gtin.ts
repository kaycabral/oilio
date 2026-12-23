import type { Fetch } from '@cbrl/dfe'

export const GTIN_SERVICE_URL = 'https://dfe-servico.svrs.rs.gov.br/ws/ccgConsGTIN/ccgConsGTIN.asmx'
export const MAX_GTINS = 20
const WSDL = 'http://www.portalfiscal.inf.br/nfe/wsdl/ccgConsGtin'
const SOAP = 'http://www.w3.org/2003/05/soap-envelope'
const NFE = 'http://www.portalfiscal.inf.br/nfe'

export interface GtinLookup {
  readonly gtin: string
  readonly cStat: number | null
  readonly xMotivo: string | null
  readonly xProd: string | null
  readonly ncm: string | null
  readonly cest: readonly string[]
  readonly tpGTIN: string | null
  readonly error?: string
  readonly raw?: string
}

/** The GTIN in its shortest standard length: a GTIN-14 with a leading zero becomes the GTIN-13. */
export function sefazGtin(gtin: string): string {
  const digits = gtin.replace(/\D/g, '')
  return digits.length === 14 && digits.startsWith('0') ? digits.slice(1) : digits
}

export function gtinEnvelope(gtin: string): string {
  return (
    `<soap12:Envelope xmlns:soap12="${SOAP}"><soap12:Body>` +
    `<ccgConsGTIN xmlns="${WSDL}"><nfeDadosMsg><consGTIN versao="1.00" xmlns="${NFE}">` +
    `<GTIN>${sefazGtin(gtin)}</GTIN></consGTIN></nfeDadosMsg></ccgConsGTIN>` +
    `</soap12:Body></soap12:Envelope>`
  )
}

function tag(xml: string, name: string): string | null {
  const match = new RegExp(
    `<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:[\\w-]+:)?${name}>`,
  ).exec(xml)
  return match ? decodeXml(match[1].trim()) : null
}

function tags(xml: string, name: string): string[] {
  const pattern = new RegExp(
    `<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:[\\w-]+:)?${name}>`,
    'g',
  )
  return [...xml.matchAll(pattern)].map((match) => decodeXml(match[1].trim()))
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

export function parseGtinResponse(gtin: string, body: string): GtinLookup {
  const xml = body.includes('&lt;') ? decodeXml(body) : body
  const code = tag(xml, 'cStat')
  return {
    gtin,
    cStat: code === null ? null : Number(code),
    xMotivo: tag(xml, 'xMotivo'),
    xProd: tag(xml, 'xProd'),
    ncm: tag(xml, 'NCM'),
    cest: tags(xml, 'CEST'),
    tpGTIN: tag(xml, 'tpGTIN'),
  }
}

export async function lookupGtin(fetch: Fetch, gtin: string): Promise<GtinLookup> {
  const response = await fetch(GTIN_SERVICE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': `application/soap+xml; charset=utf-8; action="${WSDL}/ccgConsGTIN"`,
    },
    body: gtinEnvelope(gtin),
    signal: AbortSignal.timeout(20_000),
  })
  const body = await response.text()
  const parsed = parseGtinResponse(gtin, body)
  if (parsed.cStat !== null) return parsed
  return { ...parsed, error: `http_${response.status}`, raw: body.slice(0, 600) }
}

export function validGtins(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_GTINS) return null
  const gtins = value.map((item) => String(item))
  return gtins.every((gtin) => /^\d{8}$|^\d{12,14}$/.test(gtin)) ? gtins : null
}

export type GtinClaim = 'ok' | 'throttled' | 'rate_limited' | 'disabled' | 'not_in_catalog'

function unanswered(gtin: string, error: string): GtinLookup {
  return { gtin, cStat: null, xMotivo: null, xProd: null, ncm: null, cest: [], tpGTIN: null, error }
}

/**
 * Queries each GTIN in turn. Every call to SEFAZ first takes a slot from the
 * database (`claim`), which holds the switch, the minimum interval between calls
 * and the daily cap per org; a throttled slot waits and asks again.
 */
export async function lookupGtins(
  fetch: Fetch,
  gtins: readonly string[],
  claim: (gtin: string) => Promise<GtinClaim>,
  waitMs = 2_000,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<GtinLookup[]> {
  const results: GtinLookup[] = []
  for (const gtin of gtins) {
    let slot = await claim(gtin)
    for (let retry = 0; slot === 'throttled' && retry < 5; retry += 1) {
      await sleep(waitMs)
      slot = await claim(gtin)
    }
    if (slot !== 'ok') {
      results.push(unanswered(gtin, slot === 'throttled' ? 'rate_limited' : slot))
      continue
    }
    try {
      results.push(await lookupGtin(fetch, gtin))
    } catch (error) {
      results.push(
        unanswered(gtin, error instanceof Error ? `${error.name}: ${error.message}` : 'unknown'),
      )
    }
  }
  return results
}
