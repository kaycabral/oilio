import { assertEquals } from '@std/assert'
import { MAX_BURNED_NUMBERS, skippingBurnedNumbers } from './numbering.ts'
import type { Outcome } from './session.ts'

function rejected(code: number, number: number): Outcome {
  return {
    ok: false,
    error: 'rejected',
    code,
    message: 'Rejeição',
    documentId: `doc-${number}`,
    number,
  }
}

function attempts(outcomes: Outcome[]) {
  let index = 0
  return () => Promise.resolve(outcomes[index++])
}

Deno.test(
  'a voided number (206) is burned and the retry with the next number goes out',
  async () => {
    const burned: string[] = []
    const outcome = await skippingBurnedNumbers(
      attempts([
        rejected(206, 3),
        {
          ok: true,
          documentId: 'doc-4',
          protocol: 'p',
        },
      ]),
      (id) => Promise.resolve(burned.push(id)),
    )
    assertEquals(burned, ['doc-3'])
    assertEquals(outcome, {
      ok: true,
      documentId: 'doc-4',
      protocol: 'p',
      skippedNumbers: [3],
    })
  },
)

Deno.test('a duplicate (539) burns the number too', async () => {
  const burned: string[] = []
  const outcome = await skippingBurnedNumbers(
    attempts([rejected(539, 7), rejected(225, 8)]),
    (id) => Promise.resolve(burned.push(id)),
  )
  assertEquals(burned, ['doc-7'])
  assertEquals(outcome.code, 225)
  assertEquals(outcome.skippedNumbers, [7])
})

Deno.test('other rejections keep the number', async () => {
  const burned: string[] = []
  const outcome = await skippingBurnedNumbers(attempts([rejected(225, 3)]), (id) =>
    Promise.resolve(burned.push(id)),
  )
  assertEquals(burned, [])
  assertEquals(outcome, rejected(225, 3))
})

Deno.test('a run of burned numbers stops after the limit', async () => {
  const burned: string[] = []
  const outcome = await skippingBurnedNumbers(
    attempts([rejected(206, 1), rejected(206, 2), rejected(206, 3), rejected(206, 4)]),
    (id) => Promise.resolve(burned.push(id)),
  )
  assertEquals(burned.length, MAX_BURNED_NUMBERS)
  assertEquals(outcome.skippedNumbers, [1, 2, 3])
  assertEquals(outcome.ok, false)
})
