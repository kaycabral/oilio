import { assertRejects, assertStringIncludes } from '@std/assert'
import { createScenarioSefaz, FAKE_OUTAGE_SERIES, FAKE_TAKEN_NUMBER_SERIES } from './session.ts'

const AUTHORIZATION =
  'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4/nfeAutorizacaoLote"'

function accessKey(series: number, number: number, emission: '1' | '9'): string {
  const head = `13261244769371000108${'65'}${String(series).padStart(3, '0')}`
  return `${head}${String(number).padStart(9, '0')}${emission}123456780`
}

function send(series: number, number: number, emission: '1' | '9'): Promise<Response> {
  const body = `<enviNFe><tpAmb>2</tpAmb><NFe><infNFe Id="NFe${accessKey(
    series,
    number,
    emission,
  )}"/></NFe></enviNFe>`
  return createScenarioSefaz()('https://fake', {
    method: 'POST',
    headers: { 'content-type': AUTHORIZATION },
    body,
  })
}

Deno.test('the outage series finds SEFAZ out of reach for normal emission', async () => {
  await assertRejects(() => send(FAKE_OUTAGE_SERIES, 1, '1'), TypeError)
})

Deno.test('the outage series authorizes the contingency invoice', async () => {
  assertStringIncludes(await (await send(FAKE_OUTAGE_SERIES, 1, '9')).text(), '<cStat>100</cStat>')
})

Deno.test('the taken-number series rejects number 1 with 539 and authorizes the next', async () => {
  assertStringIncludes(
    await (await send(FAKE_TAKEN_NUMBER_SERIES, 1, '1')).text(),
    '<cStat>539</cStat>',
  )
  assertStringIncludes(
    await (await send(FAKE_TAKEN_NUMBER_SERIES, 2, '1')).text(),
    '<cStat>100</cStat>',
  )
})

Deno.test('any other series is authorized', async () => {
  assertStringIncludes(await (await send(1, 1, '1')).text(), '<cStat>100</cStat>')
})
