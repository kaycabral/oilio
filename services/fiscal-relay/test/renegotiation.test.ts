import assert from 'node:assert/strict'
import { constants } from 'node:crypto'
import type { Server } from 'node:http'
import { createServer as createHttpsServer, type Server as HttpsServer } from 'node:https'
import { TLSSocket } from 'node:tls'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { createRelayServer, type LogEntry } from '../src/relay.ts'
import { listen } from './listen.ts'
import { createPki, type Pki } from './pki.ts'

const TOKEN = 'test-token-with-at-least-32-characters'

let pki: Pki
let upstream: HttpsServer
let relay: Server
let upstreamHost = ''
let relayUrl = ''
const logs: LogEntry[] = []
const sawCertificateBeforeRenegotiation: boolean[] = []

beforeAll(async () => {
  pki = createPki()
  upstream = createHttpsServer(
    {
      key: pki.serverKeyPem,
      cert: pki.serverCertPem,
      ca: pki.caPem,
      requestCert: false,
      maxVersion: 'TLSv1.2',
      secureOptions: constants.SSL_OP_NO_SESSION_RESUMPTION_ON_RENEGOTIATION,
    },
    (request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        const socket = request.socket
        if (!(socket instanceof TLSSocket)) throw new Error('not tls')
        sawCertificateBeforeRenegotiation.push(Boolean(socket.getPeerCertificate()?.subject))
        socket.renegotiate({ requestCert: true, rejectUnauthorized: true }, (error) => {
          if (error) {
            response.destroy(error)
            return
          }
          const peer = socket.getPeerCertificate()
          response.writeHead(200, { 'content-type': 'text/plain' })
          response.end(
            `${String(peer.subject.CN)}|${request.method ?? ''}|${Buffer.concat(chunks).toString()}`,
          )
        })
      })
    },
  )
  const upstreamPort = await listen(upstream)
  upstreamHost = `localhost:${upstreamPort}`
  relay = createRelayServer({
    token: TOKEN,
    allowedHosts: [upstreamHost],
    ca: [pki.caPem],
    log: (entry) => logs.push(entry),
  })
  relayUrl = `http://127.0.0.1:${await listen(relay)}`
})

afterAll(() => {
  relay.close()
  upstream.close()
})

async function relayForward(overrides: Record<string, unknown> = {}): Promise<Response> {
  return await fetch(`${relayUrl}/forward`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      url: `https://${upstreamHost}/ws`,
      method: 'POST',
      headers: { 'content-type': 'application/soap+xml' },
      body: '<envelope/>',
      certificatePem: pki.clientCertPem,
      privateKeyPem: pki.clientKeyPem,
      timeoutMs: 5_000,
      ...overrides,
    }),
  })
}

test('completes a TLS renegotiation that asks for the client certificate after the request', async () => {
  const response = await relayForward()
  assert.equal(response.status, 200)
  expect(await response.json()).toMatchObject({
    status: 200,
    headers: { 'content-type': 'text/plain' },
    bodyBase64: Buffer.from('Relay Test Client|POST|<envelope/>').toString('base64'),
  })
  assert.equal(sawCertificateBeforeRenegotiation.at(-1), false)
})

test('reports an upstream failure as 502 with only the error class', async () => {
  const response = await relayForward({
    certificatePem: pki.caPem,
    privateKeyPem: pki.serverKeyPem,
  })
  assert.equal(response.status, 502)
  expect(await response.json()).toMatchObject({ error: 'upstream_failure' })
  const entry = logs.at(-1)
  assert.equal(entry?.host, upstreamHost)
  assert.equal(entry?.status, 502)
  assert.doesNotMatch(JSON.stringify(logs), /BEGIN|PRIVATE|envelope/)
})

test('refuses a host outside the allowlist without connecting', async () => {
  const response = await relayForward({ url: 'https://example.com/ws' })
  assert.equal(response.status, 403)
})
