import { createFakeSefaz } from '@cbrl/dfe'
import { assertEquals } from '@std/assert'
import { checkRegistry } from './registry.ts'

const CNPJ = '11222333000181'
const NOW = new Date('2026-12-16T12:00:00Z')

function input(fetch = createFakeSefaz(), state = 'AM') {
  return { fetch, state, cnpj: CNPJ, environment: 'homologation' as const, now: NOW }
}

Deno.test('registry: the enabled registration of the CNPJ is found', async () => {
  const fetch = createFakeSefaz({
    registry: ({ state }) => [
      { state, stateRegistration: '041111110', cnpj: CNPJ, enabled: false, name: 'ACME' },
      {
        state,
        stateRegistration: '041234561',
        cnpj: CNPJ,
        enabled: true,
        name: 'ACME',
        taxRegime: 'SIMPLES NACIONAL',
      },
    ],
  })
  assertEquals(await checkRegistry(input(fetch, 'am')), {
    status: 'found',
    checkedAt: NOW.toISOString(),
    stateRegistration: '041234561',
    enabled: true,
    taxRegime: 'SIMPLES NACIONAL',
    name: 'ACME',
  })
})

Deno.test('registry: a closed registration is still reported, as not enabled', async () => {
  const fetch = createFakeSefaz({
    registry: ({ state }) => [
      { state, stateRegistration: '041111110', cnpj: CNPJ, enabled: false, name: 'ACME' },
    ],
  })
  const check = await checkRegistry(input(fetch))
  assertEquals(check.status === 'found' && check.enabled, false)
  assertEquals(check.status, 'found')
})

Deno.test('registry: no registration in the state', async () => {
  const check = await checkRegistry(input(createFakeSefaz({ registry: () => [] })))
  assertEquals(check, { status: 'not_found', checkedAt: NOW.toISOString() })
})

Deno.test('registry: a state without the service keeps the IE by hand', async () => {
  const check = await checkRegistry(input(createFakeSefaz(), 'RJ'))
  assertEquals(check, { status: 'unsupported', checkedAt: NOW.toISOString() })
})

Deno.test('registry: an unreachable service degrades to unavailable', async () => {
  const check = await checkRegistry(
    input(() => Promise.reject(new TypeError('error sending request: renegotiation'))),
  )
  assertEquals(check, { status: 'unavailable', checkedAt: NOW.toISOString() })
})
