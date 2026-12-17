import { assertEquals } from '@std/assert'
import { createLookup, parseLookupRequest } from './lookup.ts'

const CNPJ = '11222333000181'
const CEP = {
  cep: '01310100',
  state: 'SP',
  city: 'São Paulo',
  neighborhood: 'Bela Vista',
  street: 'Avenida Paulista',
}

function fakeFetch(respond: (url: string) => Response) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetch = (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return Promise.resolve(respond(url))
  }
  return { fetch, calls }
}

function clock() {
  let now = 0
  return { now: () => now, advance: (ms: number) => (now += ms) }
}

Deno.test('a CNPJ answer comes back as BrasilAPI sends it, with a User-Agent', async () => {
  const { fetch, calls } = fakeFetch(() => Response.json({ razao_social: 'ACME' }))
  const lookup = createLookup({ fetch, now: clock().now })
  assertEquals(await lookup('u1', { kind: 'cnpj', taxId: '11.222.333/0001-81' }), {
    ok: true,
    data: { razao_social: 'ACME' },
  })
  assertEquals(calls[0]?.url, `https://brasilapi.com.br/api/cnpj/v1/${CNPJ}`)
  assertEquals(new Headers(calls[0]?.init?.headers).get('user-agent'), 'oilio')
})

Deno.test('an invalid CNPJ or CEP never reaches BrasilAPI', async () => {
  const { fetch, calls } = fakeFetch(() => Response.json({}))
  const lookup = createLookup({ fetch, now: clock().now })
  assertEquals(await lookup('u1', { kind: 'cnpj', taxId: '11222333000182' }), {
    ok: false,
    error: 'invalid',
  })
  assertEquals(await lookup('u1', { kind: 'postal_code', postalCode: '0131' }), {
    ok: false,
    error: 'invalid',
  })
  assertEquals(calls.length, 0)
})

Deno.test('not found and upstream failures are told apart', async () => {
  let status = 404
  const { fetch } = fakeFetch(() => new Response(null, { status }))
  const lookup = createLookup({ fetch, now: clock().now })
  assertEquals(await lookup('u1', { kind: 'cnpj', taxId: CNPJ }), {
    ok: false,
    error: 'not_found',
  })
  status = 503
  assertEquals(await lookup('u1', { kind: 'postal_code', postalCode: '01310-100' }), {
    ok: false,
    error: 'upstream',
  })
  assertEquals(await lookup('u1', { kind: 'postal_code', postalCode: '01310-101' }), {
    ok: false,
    error: 'upstream',
  })
})

Deno.test('a network failure on the CNPJ is an upstream error', async () => {
  const lookup = createLookup({
    fetch: () => Promise.reject(new TypeError('offline')),
    now: clock().now,
  })
  assertEquals(await lookup('u1', { kind: 'cnpj', taxId: CNPJ }), {
    ok: false,
    error: 'upstream',
  })
})

Deno.test('a CEP comes back as the address, cached until it expires', async () => {
  const time = clock()
  const { fetch, calls } = fakeFetch(() => Response.json(CEP))
  const lookup = createLookup({ fetch, now: time.now })
  const address = {
    postalCode: '01310100',
    state: 'SP',
    city: 'São Paulo',
    neighborhood: 'Bela Vista',
    street: 'Avenida Paulista',
  }
  assertEquals(await lookup('u1', { kind: 'postal_code', postalCode: '01310-100' }), {
    ok: true,
    data: address,
  })
  await lookup('u2', { kind: 'postal_code', postalCode: '01310100' })
  assertEquals(calls.length, 1)
  time.advance(8 * 86_400_000)
  await lookup('u1', { kind: 'postal_code', postalCode: '01310100' })
  assertEquals(calls.length, 2)
})

Deno.test('upstream failures are not cached', async () => {
  let fail = true
  const { fetch, calls } = fakeFetch(() =>
    fail ? new Response(null, { status: 500 }) : Response.json({ razao_social: 'ACME' }),
  )
  const lookup = createLookup({ fetch, now: clock().now })
  await lookup('u1', { kind: 'cnpj', taxId: CNPJ })
  fail = false
  assertEquals((await lookup('u1', { kind: 'cnpj', taxId: CNPJ })).ok, true)
  assertEquals(calls.length, 2)
})

Deno.test('each user has a limit of lookups per minute', async () => {
  const time = clock()
  const { fetch } = fakeFetch(() => Response.json(CEP))
  const lookup = createLookup({ fetch, now: time.now, limitPerMinute: 2, maxEntries: 1 })
  const request = { kind: 'postal_code', postalCode: '01310100' } as const
  await lookup('u1', request)
  await lookup('u1', request)
  assertEquals(await lookup('u1', request), { ok: false, error: 'rate_limited' })
  assertEquals((await lookup('u2', request)).ok, true)
  time.advance(60_000)
  assertEquals((await lookup('u1', request)).ok, true)
})

Deno.test('only known lookups are accepted', () => {
  assertEquals(parseLookupRequest({ kind: 'cnpj', taxId: CNPJ }), { kind: 'cnpj', taxId: CNPJ })
  assertEquals(parseLookupRequest({ kind: 'postal_code', postalCode: '01310100' }), {
    kind: 'postal_code',
    postalCode: '01310100',
  })
  assertEquals(parseLookupRequest({ kind: 'cnpj' }), null)
  assertEquals(parseLookupRequest(null), null)
  assertEquals(parseLookupRequest('cnpj'), null)
})
