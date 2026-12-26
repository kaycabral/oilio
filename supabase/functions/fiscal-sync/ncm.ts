export const NCM_SOURCE_URL =
  'https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json?perfil=PUBLICO'

export type NcmCode = {
  code: string
  description: string
  validFrom: string
  validTo: string | null
  act: string | null
}

export type NcmFeed = { version: string; codes: NcmCode[] }

type RawEntry = Record<string, unknown>

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function isoDate(value: unknown): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text(value))
  if (!match) return null
  const [, day, month, year] = match
  return year === '9999' ? null : `${year}-${month}-${day}`
}

function act(entry: RawEntry): string | null {
  const kind = text(entry.Tipo_Ato_Ini)
  const number = text(entry.Numero_Ato_Ini)
  const year = text(entry.Ano_Ato_Ini)
  if (!kind || !number) return null
  return year ? `${kind} ${number}/${year}` : `${kind} ${number}`
}

export function parseNcmFeed(body: string): NcmFeed {
  const json: unknown = JSON.parse(body.replace(/^\uFEFF/, ''))
  if (!json || typeof json !== 'object' || !('Nomenclaturas' in json)) {
    throw new Error('ncm_feed_without_nomenclaturas')
  }
  const root = json as Record<string, unknown>
  const entries = Array.isArray(root.Nomenclaturas) ? root.Nomenclaturas : []
  const version = [text(root.Data_Ultima_Atualizacao_NCM), text(root.Ato)]
    .filter(Boolean)
    .join(' · ')
  if (!version) throw new Error('ncm_feed_without_version')

  const codes = new Map<string, NcmCode>()
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue
    const entry = raw as RawEntry
    const code = text(entry.Codigo).replace(/\D/g, '')
    const validFrom = isoDate(entry.Data_Inicio)
    const description = text(entry.Descricao)
    if (code.length !== 8 || !validFrom || !description) continue
    codes.set(code, {
      code,
      description,
      validFrom,
      validTo: isoDate(entry.Data_Fim),
      act: act(entry),
    })
  }
  return { version, codes: [...codes.values()].sort((a, b) => a.code.localeCompare(b.code)) }
}

export async function feedHash(codes: NcmCode[]): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(codes)),
  )
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export type SyncDeps = {
  fetch: (input: string, init?: RequestInit) => Promise<Response>
  lastSyncedAt: () => Promise<Date | null>
  apply: (version: string, hash: string, codes: NcmCode[]) => Promise<unknown>
  recordFailure: (error: string) => Promise<void>
  now: () => number
}

export const MIN_INTERVAL_MS = 60 * 60 * 1000

export type SyncResult =
  | { ok: true; result: unknown }
  | { ok: false; error: 'too_soon' }
  | { ok: false; error: 'sync_failed'; detail: string }

export async function syncNcm(deps: SyncDeps): Promise<SyncResult> {
  const last = await deps.lastSyncedAt()
  if (last && deps.now() - last.getTime() < MIN_INTERVAL_MS) return { ok: false, error: 'too_soon' }
  try {
    const response = await deps.fetch(NCM_SOURCE_URL, {
      headers: { accept: 'application/json', 'user-agent': 'oilio' },
    })
    if (!response.ok) throw new Error(`ncm_feed_http_${response.status}`)
    const feed = parseNcmFeed(await response.text())
    const result = await deps.apply(feed.version, await feedHash(feed.codes), feed.codes)
    return { ok: true, result }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    await deps.recordFailure(detail)
    return { ok: false, error: 'sync_failed', detail }
  }
}
