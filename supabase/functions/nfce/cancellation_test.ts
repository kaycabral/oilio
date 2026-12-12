import { createFakeSefaz, createTestCertificate, type Fetch, NfceClient } from '@cbrl/dfe'
import { assertEquals, assertRejects } from '@std/assert'
import { cancelInvoice } from './cancellation.ts'
import { reservation } from './fixtures_test_data.ts'
import { toConsumerInvoice } from './invoice.ts'

const REASON = 'Cliente desistiu da compra no caixa'

async function client(fetch: Fetch) {
  return new NfceClient({
    state: 'AM',
    environment: 'homologation',
    certificate: await createTestCertificate({ cnpj: '11222333000181' }),
    fetch,
    software: { name: 'oilio', version: 'test' },
    csc: { id: '000001', secret: 'A1B2C3D4E5F6G7H8I9J0K1L2M3N4O5P6Q7R8' },
  })
}

function losingEventAnswers(fetch: Fetch): { fetch: Fetch; lose: () => void } {
  let lost = false
  return {
    lose: () => {
      lost = true
    },
    fetch: async (url, init) => {
      const response = await fetch(url, init)
      const isEvent = (new Headers(init.headers).get('content-type') ?? '').includes(
        'NFeRecepcaoEvento4',
      )
      if (lost && isEvent) {
        lost = false
        throw new TypeError('connection reset')
      }
      return response
    },
  }
}

async function authorized(sefaz: NfceClient) {
  const result = await sefaz.authorize(toConsumerInvoice(reservation, new Date()))
  if (result.status !== 'authorized') throw new Error('not authorized')
  return { accessKey: result.accessKey, protocol: result.protocol, reason: REASON }
}

Deno.test('a cancellation whose answer was lost ends cancelled on the next attempt', async () => {
  const network = losingEventAnswers(createFakeSefaz())
  const sefaz = await client(network.fetch)
  const input = await authorized(sefaz)

  network.lose()
  const first = await cancelInvoice(sefaz, input)
  assertEquals(first.status, 'cancelled')

  const again = await cancelInvoice(sefaz, input)
  assertEquals(again.status, 'cancelled')
  if (first.status === 'cancelled' && again.status === 'cancelled') {
    assertEquals(again.protocol, first.protocol)
  }
})

Deno.test('a plain cancellation is cancelled with its protocol', async () => {
  const sefaz = await client(createFakeSefaz())
  const result = await cancelInvoice(sefaz, await authorized(sefaz))
  assertEquals(result.status, 'cancelled')
})

Deno.test('a failure with nothing registered is raised', async () => {
  const sefaz = await client(createFakeSefaz())
  const input = await authorized(sefaz)
  const broken = await client(() => Promise.reject(new TypeError('offline')))
  await assertRejects(() => cancelInvoice(broken, input), TypeError)
})
