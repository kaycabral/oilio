import { createTestCertificate } from '@cbrl/dfe'
import { assertEquals } from '@std/assert'
import { type ClosableFetch, createFiscalFetch, relayConfig } from '../_shared/fiscal_fetch.ts'

function recorder(name: string, calls: string[]): ClosableFetch {
  return Object.assign(
    (input: string) => {
      calls.push(`${name} ${input}`)
      return Promise.resolve(new Response(name))
    },
    { close: () => void calls.push(`${name} closed`) },
  )
}

Deno.test('relayConfig: needs both the url and the token', () => {
  const env = (values: Record<string, string>) => (name: string) => values[name]
  assertEquals(relayConfig(env({})), null)
  assertEquals(relayConfig(env({ FISCAL_RELAY_URL: 'https://relay' })), null)
  assertEquals(relayConfig(env({ FISCAL_RELAY_TOKEN: 't' })), null)
  assertEquals(relayConfig(env({ FISCAL_RELAY_URL: ' ', FISCAL_RELAY_TOKEN: 't' })), null)
  assertEquals(relayConfig(env({ FISCAL_RELAY_URL: 'https://relay', FISCAL_RELAY_TOKEN: 't' })), {
    url: 'https://relay',
    token: 't',
  })
})

Deno.test('createFiscalFetch: without a relay every host goes direct', async () => {
  const calls: string[] = []
  const certificate = await createTestCertificate({ cnpj: '11222333000181' })
  const fetch = createFiscalFetch(certificate, null, recorder('direct', calls))
  await fetch('https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx', {})
  fetch.close()
  assertEquals(calls, [
    'direct https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
    'direct closed',
  ])
})

Deno.test(
  'createFiscalFetch: with a relay only the renegotiating hosts go through it',
  async () => {
    const calls: string[] = []
    const certificate = await createTestCertificate({ cnpj: '11222333000181' })
    const fetch = createFiscalFetch(
      certificate,
      { url: 'https://relay', token: 't' },
      recorder('direct', calls),
      recorder('relay', calls),
    )
    for (const url of [
      'https://nfce.sefaz.am.gov.br/nfce-services/services/NfeAutorizacao4',
      'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
      'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
      'https://www.sefazvirtual.fazenda.gov.br/NFeAutorizacao4/NFeAutorizacao4.asmx',
      'https://sefin.nfse.gov.br/SefinNacional/nfse',
    ])
      await fetch(url, {})
    fetch.close()
    assertEquals(calls, [
      'direct https://nfce.sefaz.am.gov.br/nfce-services/services/NfeAutorizacao4',
      'relay https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
      'relay https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
      'relay https://www.sefazvirtual.fazenda.gov.br/NFeAutorizacao4/NFeAutorizacao4.asmx',
      'relay https://sefin.nfse.gov.br/SefinNacional/nfse',
      'direct closed',
      'relay closed',
    ])
  },
)
