import type { Fetch } from '@cbrl/dfe'
import { assertEquals } from '@std/assert'
import { localDate, lookupIssRate } from './iss_rate.ts'

function adn(routes: Record<string, [number, unknown]>): Fetch {
  return (url) => {
    const path = url.replace(/^https:\/\/[^/]+\/parametrizacao/, '')
    const [status, body] = routes[path] ?? [404, { mensagem: 'not found' }]
    return Promise.resolve(new Response(JSON.stringify(body), { status }))
  }
}

const AGREEMENT: [number, unknown] = [
  200,
  { parametrosConvenio: { aderenteAmbienteNacional: 1, aderenteEmissorNacional: 1 } },
]

function lookup(fetch: Fetch, log: (...data: unknown[]) => void = () => {}) {
  return lookupIssRate({
    fetch,
    environment: 'restricted',
    cityIbgeCode: '1302603',
    nationalCode: '060101',
    date: '2026-12-18',
    log,
  })
}

Deno.test('iss rate: the municipality rates of the cTribNac', async () => {
  const fetch = adn({
    '/1302603/convenio': AGREEMENT,
    '/1302603/2026-12-18/servicos': [
      200,
      {
        servicos: [
          {
            codigoTributacaoNacional: '060101',
            codigoTributacaoMunicipal: '100',
            descricao: 'Barbearia'.padEnd(300, '.'),
            aliquota: 5,
          },
          { codigoTributacaoNacional: '140101', codigoTributacaoMunicipal: '100', aliquota: 3 },
        ],
      },
    ],
  })
  const result = await lookup(fetch)
  assertEquals(result.status, 'found')
  if (result.status !== 'found') return
  assertEquals(result.agreement, true)
  assertEquals(result.rates.length, 1)
  assertEquals(result.rates[0].rate, 5)
  assertEquals(result.rates[0].municipalCode, '100')
  assertEquals(result.rates[0].description.length, 160)
})

Deno.test('iss rate: a municipality without agreement or service is not found', async () => {
  assertEquals(await lookup(adn({})), { status: 'not_found', agreement: false })
  assertEquals(
    await lookup(
      adn({ '/1302603/convenio': AGREEMENT, '/1302603/2026-12-18/servicos': [404, {}] }),
    ),
    { status: 'not_found', agreement: true },
  )
})

Deno.test('iss rate: any failure degrades to unavailable', async () => {
  const logged: unknown[][] = []
  const broken: Fetch = () => Promise.reject(new TypeError('peer closed connection'))
  assertEquals(await lookup(broken, (...data) => logged.push(data)), { status: 'unavailable' })
  assertEquals(
    await lookup(adn({ '/1302603/convenio': [403, '<html>'] }), (...data) => logged.push(data)),
    { status: 'unavailable' },
  )
  assertEquals(logged.length, 2)
  assertEquals(logged[0][0], 'nfse iss lookup failed')
})

Deno.test('iss rate: the date is local to the timezone', () => {
  assertEquals(localDate(new Date('2026-12-19T02:00:00Z'), 'America/Sao_Paulo'), '2026-12-18')
})
