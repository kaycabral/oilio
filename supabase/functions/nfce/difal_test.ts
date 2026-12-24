import { assertEquals } from '@std/assert'
import { difalAmounts, difalRateAt, issueDate, type DifalRateRow } from './difal.ts'
import { interstateRate } from './nfe_invoice.ts'

const row = (overrides: Partial<DifalRateRow>): DifalRateRow => ({
  uf: 'AL',
  internal_rate: '20.50',
  fcp_rate: '0.00',
  base_rule: 'single',
  valid_from: null,
  valid_to: null,
  verified: true,
  ...overrides,
})

const AL = [
  row({ internal_rate: '19.00', valid_to: '2026-04-01' }),
  row({ valid_from: '2026-04-01' }),
]

Deno.test('the rate in force at the issue date wins', () => {
  assertEquals(difalRateAt(AL, 'AL', '2026-03-31')?.internalRate, 19)
  assertEquals(difalRateAt(AL, 'AL', '2026-04-01')?.internalRate, 20.5)
  assertEquals(difalRateAt(AL, 'AL', '2027-01-15'), {
    state: 'AL',
    internalRate: 20.5,
    fcpRate: 0,
    verified: true,
  })
})

Deno.test('a UF without a row, a future rate or an unverified one is not released', () => {
  assertEquals(difalRateAt(AL, 'SP', '2026-12-24'), null)
  assertEquals(difalRateAt([row({ valid_from: '2027-03-11' })], 'AL', '2026-12-24'), null)
  assertEquals(
    difalRateAt([row({ uf: 'MS', verified: false })], 'MS', '2026-12-24')?.verified,
    false,
  )
  assertEquals(difalRateAt([row({ base_rule: 'double' })], 'AL', '2026-12-24')?.verified, false)
})

Deno.test('DIFAL of the base única: AM to SP, 18% internal, 12% interstate', () => {
  assertEquals(difalAmounts(100_000, { internalRate: 18, interstateRate: 12, fcpRate: 0 }), {
    baseCents: 100_000,
    destinationCents: 6_000,
    fcpCents: 0,
    originCents: 0,
  })
})

Deno.test('DIFAL with poverty fund and imported goods: 22% + 2% FCP over 4%', () => {
  assertEquals(difalAmounts(12_345, { internalRate: 22, interstateRate: 4, fcpRate: 2 }), {
    baseCents: 12_345,
    destinationCents: 2_222,
    fcpCents: 247,
    originCents: 0,
  })
})

Deno.test('DIFAL from Amazonas: 12% to every UF, 4% for imported goods', () => {
  for (const to of ['SP', 'RJ', 'MG', 'PR', 'SC', 'RS', 'ES', 'BA', 'PA', 'DF']) {
    assertEquals(interstateRate('AM', to, 0), 12)
    assertEquals(interstateRate('AM', to, 1), 4)
  }
  for (const origin of [1, 2, 3, 8]) assertEquals(interstateRate('AM', 'SP', origin), 4)
  for (const origin of [0, 4, 5, 6, 7]) assertEquals(interstateRate('AM', 'SP', origin), 12)
})

Deno.test('the issue date is counted in Brasília time', () => {
  assertEquals(issueDate(new Date('2026-04-01T02:00:00Z')), '2026-03-31')
  assertEquals(issueDate(new Date('2026-04-01T03:00:00Z')), '2026-04-01')
})
