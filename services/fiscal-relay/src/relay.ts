import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { Agent, request } from 'node:https'

export const MAX_REQUEST_BYTES = 5 * 1024 * 1024
export const MAX_RESPONSE_BYTES = 20 * 1024 * 1024
export const DEFAULT_TIMEOUT_MS = 30_000
export const MAX_TIMEOUT_MS = 110_000

export const ALLOWED_HOSTS: readonly string[] = [
  'www1.nfe.fazenda.gov.br',
  'www.nfe.fazenda.gov.br',
  'hom1.nfe.fazenda.gov.br',
  'www.sefazvirtual.fazenda.gov.br',
  'hom.sefazvirtual.fazenda.gov.br',
  'sefin.nfse.gov.br',
  'sefin.producaorestrita.nfse.gov.br',
  'adn.nfse.gov.br',
  'adn.producaorestrita.nfse.gov.br',
]

const ALLOWED_METHODS = new Set(['GET', 'POST'])

const DROPPED_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'accept-encoding',
  'keep-alive',
  'upgrade',
  'proxy-authorization',
  'te',
  'trailer',
])

const DROPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'set-cookie',
])

export interface RelayConfig {
  readonly token: string
  readonly allowedHosts: readonly string[]
  readonly ca: readonly string[]
  readonly log?: (entry: LogEntry) => void
}

export interface LogEntry {
  readonly event: 'forward'
  readonly host: string
  readonly status: number
  readonly durationMs: number
  readonly errorClass?: string
}

export interface ForwardRequest {
  readonly url: string
  readonly method: string
  readonly headers: Readonly<Record<string, string>>
  readonly body?: string
  readonly certificatePem: string
  readonly privateKeyPem: string
  readonly timeoutMs: number
}

export interface ForwardResponse {
  readonly status: number
  readonly headers: Record<string, string>
  readonly bodyBase64: string
}

export class RelayError extends Error {
  override name = 'RelayError'
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

export function isAuthorized(header: string | undefined, token: string): boolean {
  if (token.length === 0 || header === undefined) return false
  const match = /^Bearer (.+)$/.exec(header)
  if (!match?.[1]) return false
  return timingSafeEqual(digest(match[1]), digest(token))
}

export function targetUrl(raw: unknown, allowedHosts: readonly string[]): URL {
  if (typeof raw !== 'string') throw new RelayError(400, 'invalid_url')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new RelayError(400, 'invalid_url')
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') {
    throw new RelayError(400, 'invalid_url')
  }
  if (!allowedHosts.includes(url.host)) throw new RelayError(403, 'host_not_allowed')
  return url
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((item) => typeof item === 'string')
  )
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function field(source: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(source, key) ? source[key] : undefined
}

export function parseForwardRequest(raw: unknown, allowedHosts: readonly string[]): ForwardRequest {
  if (!isObject(raw)) throw new RelayError(400, 'invalid_body')
  const source = raw
  const url = targetUrl(field(source, 'url'), allowedHosts)
  const method = field(source, 'method') ?? 'POST'
  if (typeof method !== 'string' || !ALLOWED_METHODS.has(method)) {
    throw new RelayError(400, 'invalid_method')
  }
  const headers = field(source, 'headers') ?? {}
  if (!isStringRecord(headers)) throw new RelayError(400, 'invalid_headers')
  const body = field(source, 'body')
  if (body !== undefined && typeof body !== 'string') throw new RelayError(400, 'invalid_body')
  const certificatePem = field(source, 'certificatePem')
  const privateKeyPem = field(source, 'privateKeyPem')
  if (
    typeof certificatePem !== 'string' ||
    typeof privateKeyPem !== 'string' ||
    !certificatePem.includes('-----BEGIN CERTIFICATE-----') ||
    !privateKeyPem.includes('PRIVATE KEY-----')
  ) {
    throw new RelayError(400, 'invalid_certificate')
  }
  const timeout = field(source, 'timeoutMs') ?? DEFAULT_TIMEOUT_MS
  if (typeof timeout !== 'number' || !Number.isFinite(timeout) || timeout <= 0) {
    throw new RelayError(400, 'invalid_timeout')
  }
  return {
    url: url.toString(),
    method,
    headers,
    ...(body === undefined ? {} : { body }),
    certificatePem,
    privateKeyPem,
    timeoutMs: Math.min(Math.floor(timeout), MAX_TIMEOUT_MS),
  }
}

export async function readLimited(stream: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(stream.headers['content-length'])
  if (Number.isFinite(declared) && declared > limit) throw new RelayError(413, 'body_too_large')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size > limit) throw new RelayError(413, 'body_too_large')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks)
}

function forwardHeaders(input: Readonly<Record<string, string>>, body: Buffer | undefined) {
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(input)) {
    if (!DROPPED_REQUEST_HEADERS.has(name.toLowerCase())) headers[name] = value
  }
  if (body !== undefined) headers['content-length'] = String(body.length)
  return headers
}

function responseHeaders(message: IncomingMessage): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(message.headers)) {
    if (value === undefined || DROPPED_RESPONSE_HEADERS.has(name)) continue
    headers[name] = Array.isArray(value) ? value.join(', ') : value
  }
  return headers
}

export function forward(input: ForwardRequest, ca: readonly string[]): Promise<ForwardResponse> {
  const agent = new Agent({
    cert: input.certificatePem,
    key: input.privateKeyPem,
    ca: [...ca],
    keepAlive: false,
    maxSockets: 1,
  })
  const body = input.body === undefined ? undefined : Buffer.from(input.body, 'utf8')
  return new Promise<ForwardResponse>((resolve, reject) => {
    const outgoing = request(
      input.url,
      {
        method: input.method,
        agent,
        headers: forwardHeaders(input.headers, body),
        timeout: input.timeoutMs,
        signal: AbortSignal.timeout(input.timeoutMs),
      },
      (incoming) => {
        readLimited(incoming, MAX_RESPONSE_BYTES).then(
          (buffer) =>
            resolve({
              status: incoming.statusCode ?? 502,
              headers: responseHeaders(incoming),
              bodyBase64: buffer.toString('base64'),
            }),
          reject,
        )
      },
    )
    outgoing.on('timeout', () =>
      outgoing.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })),
    )
    outgoing.on('error', reject)
    outgoing.end(body)
  }).finally(() => agent.destroy())
}

export function errorClass(error: unknown): string {
  if (error instanceof RelayError) return error.code
  if (error instanceof Error) {
    const code = (error as Error & { code?: unknown }).code
    if (typeof code === 'string' && /^[A-Z0-9_]+$/.test(code)) return code
    return error.name
  }
  return 'unknown'
}

function send(response: ServerResponse, status: number, payload: unknown): void {
  const text = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
  })
  response.end(text)
}

function defaultLog(entry: LogEntry): void {
  let severity = 'INFO'
  if (entry.status >= 400) severity = 'WARNING'
  if (entry.status >= 500) severity = 'ERROR'
  process.stdout.write(`${JSON.stringify({ severity, ...entry })}\n`)
}

async function handleForward(
  incoming: IncomingMessage,
  response: ServerResponse,
  config: RelayConfig,
) {
  const log = config.log ?? defaultLog
  const started = performance.now()
  let host = '-'
  try {
    if (!isAuthorized(incoming.headers.authorization, config.token)) {
      throw new RelayError(401, 'unauthorized')
    }
    const raw = await readLimited(incoming, MAX_REQUEST_BYTES)
    let parsed: unknown
    try {
      parsed = JSON.parse(raw.toString('utf8'))
    } catch {
      throw new RelayError(400, 'invalid_json')
    }
    const input = parseForwardRequest(parsed, config.allowedHosts)
    host = new URL(input.url).host
    const result = await forward(input, config.ca)
    log({
      event: 'forward',
      host,
      status: result.status,
      durationMs: Math.round(performance.now() - started),
    })
    send(response, 200, result)
  } catch (error) {
    const status = error instanceof RelayError ? error.status : 502
    const code = errorClass(error)
    log({
      event: 'forward',
      host,
      status,
      durationMs: Math.round(performance.now() - started),
      errorClass: code,
    })
    if (status === 413) incoming.resume()
    send(response, status, {
      error: error instanceof RelayError ? code : 'upstream_failure',
      errorClass: code,
    })
  }
}

export function createRelayServer(config: RelayConfig): Server {
  return createServer((incoming, response) => {
    const path = new URL(incoming.url ?? '/', 'http://relay').pathname
    if (incoming.method === 'GET' && path === '/healthz') {
      send(response, 200, { ok: true })
      return
    }
    if (incoming.method === 'POST' && path === '/forward') {
      void handleForward(incoming, response, config)
      return
    }
    send(response, 404, { error: 'not_found' })
  })
}
