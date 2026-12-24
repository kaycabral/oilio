import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import {
  ALLOWED_HOSTS,
  MAX_REQUEST_BYTES,
  MAX_TIMEOUT_MS,
  RelayError,
  createRelayServer,
  errorClass,
  isAuthorized,
  parseForwardRequest,
  targetUrl,
} from '../src/relay.ts'
import { listen } from './listen.ts'

const TOKEN = 'unit-token-with-at-least-32-characters'
const CERT = '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n'
const KEY = '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n'

function valid(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    url: 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
    method: 'POST',
    headers: { 'content-type': 'application/soap+xml' },
    body: '<a/>',
    certificatePem: CERT,
    privateKeyPem: KEY,
    timeoutMs: 10_000,
    ...overrides,
  }
}

function code(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    return error instanceof RelayError ? `${error.status}:${error.code}` : 'other'
  }
  return 'ok'
}

describe('isAuthorized', () => {
  test('accepts only the exact bearer token', () => {
    expect(isAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true)
    expect(isAuthorized(`Bearer ${TOKEN}x`, TOKEN)).toBe(false)
    expect(isAuthorized(`Bearer ${TOKEN.slice(1)}`, TOKEN)).toBe(false)
    expect(isAuthorized(TOKEN, TOKEN)).toBe(false)
    expect(isAuthorized('Bearer ', TOKEN)).toBe(false)
    expect(isAuthorized(undefined, TOKEN)).toBe(false)
    expect(isAuthorized('Bearer ', '')).toBe(false)
  })
})

describe('targetUrl', () => {
  test('allows every listed host over https', () => {
    for (const host of ALLOWED_HOSTS) {
      expect(targetUrl(`https://${host}/ws`, ALLOWED_HOSTS).host).toBe(host)
    }
  })

  test('refuses anything off the allowlist', () => {
    assert.equal(
      code(() => targetUrl('https://evil.example/ws', ALLOWED_HOSTS)),
      '403:host_not_allowed',
    )
    assert.equal(
      code(() => targetUrl('https://www1.nfe.fazenda.gov.br.evil.example/', ALLOWED_HOSTS)),
      '403:host_not_allowed',
    )
    assert.equal(
      code(() => targetUrl('https://www1.nfe.fazenda.gov.br:8443/', ALLOWED_HOSTS)),
      '403:host_not_allowed',
    )
    assert.equal(
      code(() => targetUrl('http://www1.nfe.fazenda.gov.br/', ALLOWED_HOSTS)),
      '400:invalid_url',
    )
    assert.equal(
      code(() => targetUrl('https://user:pw@www1.nfe.fazenda.gov.br/', ALLOWED_HOSTS)),
      '400:invalid_url',
    )
    assert.equal(
      code(() => targetUrl('not a url', ALLOWED_HOSTS)),
      '400:invalid_url',
    )
    assert.equal(
      code(() => targetUrl(42, ALLOWED_HOSTS)),
      '400:invalid_url',
    )
  })
})

describe('parseForwardRequest', () => {
  test('keeps a valid request and caps the timeout', () => {
    const parsed = parseForwardRequest(valid({ timeoutMs: 999_999 }), ALLOWED_HOSTS)
    expect(parsed.timeoutMs).toBe(MAX_TIMEOUT_MS)
    expect(parsed.method).toBe('POST')
    expect(parsed.body).toBe('<a/>')
  })

  test('rejects malformed fields', () => {
    assert.equal(
      code(() => parseForwardRequest(null, ALLOWED_HOSTS)),
      '400:invalid_body',
    )
    assert.equal(
      code(() => parseForwardRequest([], ALLOWED_HOSTS)),
      '400:invalid_body',
    )
    assert.equal(
      code(() => parseForwardRequest(valid({ method: 'DELETE' }), ALLOWED_HOSTS)),
      '400:invalid_method',
    )
    assert.equal(
      code(() => parseForwardRequest(valid({ headers: { a: 1 } }), ALLOWED_HOSTS)),
      '400:invalid_headers',
    )
    assert.equal(
      code(() => parseForwardRequest(valid({ body: 1 }), ALLOWED_HOSTS)),
      '400:invalid_body',
    )
    assert.equal(
      code(() => parseForwardRequest(valid({ certificatePem: 'x' }), ALLOWED_HOSTS)),
      '400:invalid_certificate',
    )
    assert.equal(
      code(() => parseForwardRequest(valid({ privateKeyPem: 'x' }), ALLOWED_HOSTS)),
      '400:invalid_certificate',
    )
    assert.equal(
      code(() => parseForwardRequest(valid({ timeoutMs: -1 }), ALLOWED_HOSTS)),
      '400:invalid_timeout',
    )
  })
})

describe('errorClass', () => {
  test('keeps only codes and names, never messages', () => {
    expect(errorClass(new RelayError(413, 'body_too_large'))).toBe('body_too_large')
    assert.equal(
      errorClass(Object.assign(new Error('secret detail'), { code: 'ECONNRESET' })),
      'ECONNRESET',
    )
    expect(errorClass(Object.assign(new Error('x'), { code: 'has spaces' }))).toBe('Error')
    expect(errorClass('boom')).toBe('unknown')
  })
})

describe('server', () => {
  let server: Server
  let base = ''

  beforeAll(async () => {
    server = createRelayServer({ token: TOKEN, allowedHosts: ALLOWED_HOSTS, ca: [], log: () => {} })
    base = `http://127.0.0.1:${await listen(server)}`
  })

  afterAll(() => {
    server.close()
  })

  test('answers the health check', async () => {
    const response = await fetch(`${base}/healthz`)
    expect(response.status).toBe(200)
  })

  test('returns 404 elsewhere', async () => {
    expect((await fetch(`${base}/forward`)).status).toBe(404)
  })

  test('requires the bearer token', async () => {
    const response = await fetch(`${base}/forward`, {
      method: 'POST',
      body: JSON.stringify(valid()),
    })
    expect(response.status).toBe(401)
    const wrong = await fetch(`${base}/forward`, {
      method: 'POST',
      headers: { authorization: 'Bearer nope' },
      body: JSON.stringify(valid()),
    })
    expect(wrong.status).toBe(401)
  })

  test('rejects invalid json and bodies over the limit', async () => {
    const headers = { authorization: `Bearer ${TOKEN}` }
    assert.equal(
      (await fetch(`${base}/forward`, { method: 'POST', headers, body: '{' })).status,
      400,
    )
    const big = await fetch(`${base}/forward`, {
      method: 'POST',
      headers,
      body: 'x'.repeat(MAX_REQUEST_BYTES + 1),
    })
    expect(big.status).toBe(413)
    expect(await big.json()).toEqual({ error: 'body_too_large', errorClass: 'body_too_large' })
  })

  test('refuses a host off the allowlist', async () => {
    const response = await fetch(`${base}/forward`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify(valid({ url: 'https://example.com/' })),
    })
    expect(response.status).toBe(403)
  })
})
