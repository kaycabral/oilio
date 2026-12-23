import { assertEquals, assertStringIncludes } from '@std/assert'
import {
  type GtinClaim,
  gtinEnvelope,
  lookupGtins,
  parseGtinResponse,
  sefazGtin,
  validGtins,
} from './gtin.ts'

const FOUND =
  '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope">' +
  '<soap:Body><ccgConsGTINResult xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/ccgConsGtin">' +
  '<retConsGTIN versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe"><verAplic>RS20220324</verAplic>' +
  '<cStat>9490</cStat><xMotivo>Consulta realizada com sucesso</xMotivo><dhResp>2026-12-22T10:00:00-03:00</dhResp>' +
  '<GTIN>7891000100103</GTIN><tpGTIN>13</tpGTIN><xProd>LEITE CONDENSADO MOCA 395G</xProd>' +
  '<NCM>04029900</NCM><CEST>1700100</CEST><CEST>1700200</CEST></retConsGTIN>' +
  '</ccgConsGTINResult></soap:Body></soap:Envelope>'

Deno.test('the message is an unsigned consGTIN 1.00 with the GTIN-13', () => {
  const envelope = gtinEnvelope('07891000100103')
  assertStringIncludes(
    envelope,
    '<consGTIN versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe">',
  )
  assertStringIncludes(envelope, '<GTIN>7891000100103</GTIN>')
  assertStringIncludes(
    envelope,
    '<ccgConsGTIN xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/ccgConsGtin"><nfeDadosMsg>',
  )
})

Deno.test('only a GTIN-14 with a leading zero is shortened', () => {
  assertEquals(sefazGtin('17891000100100'), '17891000100100')
  assertEquals(sefazGtin('78912345'), '78912345')
})

Deno.test('a found GTIN yields its name, NCM and every CEST', () => {
  assertEquals(parseGtinResponse('07891000100103', FOUND), {
    gtin: '07891000100103',
    cStat: 9490,
    xMotivo: 'Consulta realizada com sucesso',
    xProd: 'LEITE CONDENSADO MOCA 395G',
    ncm: '04029900',
    cest: ['1700100', '1700200'],
    tpGTIN: '13',
  })
})

Deno.test('a list is accepted only with up to 20 well-formed GTINs', () => {
  assertEquals(validGtins(['7891000100103']), ['7891000100103'])
  assertEquals(validGtins([]), null)
  assertEquals(validGtins(['abc']), null)
  assertEquals(validGtins(Array.from({ length: 21 }, () => '7891000100103')), null)
})

Deno.test(
  'the GTINs are queried one by one, waiting while throttled, and a failure stays per GTIN',
  async () => {
    const sleeps: number[] = []
    const slots: GtinClaim[] = ['ok', 'throttled', 'ok']
    let calls = 0
    const results = await lookupGtins(
      () => {
        calls += 1
        return calls === 2
          ? Promise.reject(new TypeError('error sending request'))
          : Promise.resolve(new Response(FOUND))
      },
      ['7891000100103', '7891000100104'],
      () => Promise.resolve(slots.shift() ?? 'ok'),
      1_000,
      (ms) => {
        sleeps.push(ms)
        return Promise.resolve()
      },
    )
    assertEquals(sleeps, [1_000])
    assertEquals(results[0].cStat, 9490)
    assertEquals(results[1].error, 'TypeError: error sending request')
  },
)

Deno.test('a refused slot never reaches SEFAZ and is reported per GTIN', async () => {
  let calls = 0
  const slots: GtinClaim[] = ['rate_limited', 'disabled', 'not_in_catalog']
  const results = await lookupGtins(
    () => {
      calls += 1
      return Promise.resolve(new Response(FOUND))
    },
    ['7891000100103', '7891000100104', '7891000100105'],
    () => Promise.resolve(slots.shift() ?? 'ok'),
  )
  assertEquals(calls, 0)
  assertEquals(
    results.map((result) => result.error),
    ['rate_limited', 'disabled', 'not_in_catalog'],
  )
})

Deno.test('a slot still throttled after the retries counts as rate limited', async () => {
  let calls = 0
  const [result] = await lookupGtins(
    () => {
      calls += 1
      return Promise.resolve(new Response(FOUND))
    },
    ['7891000100103'],
    () => Promise.resolve('throttled'),
    0,
    () => Promise.resolve(),
  )
  assertEquals(calls, 0)
  assertEquals(result.error, 'rate_limited')
})

Deno.test('an answer escaped inside the SOAP result is read too', () => {
  const escaped =
    '<soap:Envelope><soap:Body><ccgConsGTINResult>' +
    '&lt;retConsGTIN&gt;&lt;cStat&gt;9490&lt;/cStat&gt;&lt;xProd&gt;FITA A &amp;amp; B&lt;/xProd&gt;&lt;/retConsGTIN&gt;' +
    '</ccgConsGTINResult></soap:Body></soap:Envelope>'
  const parsed = parseGtinResponse('7891000100103', escaped)
  assertEquals(parsed.cStat, 9490)
  assertEquals(parsed.xProd, 'FITA A & B')
})

Deno.test('an answer without cStat keeps the status and the start of the body', async () => {
  const [result] = await lookupGtins(
    () => Promise.resolve(new Response('<html>blocked</html>')),
    ['7891000100103'],
    () => Promise.resolve('ok'),
  )
  assertEquals(result.error, 'http_200')
  assertEquals(result.raw, '<html>blocked</html>')
})
