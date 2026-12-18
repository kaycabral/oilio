import { assertEquals } from '@std/assert'
import { respond } from './response.ts'

function capture(): { lines: unknown[][]; log: (...data: unknown[]) => void } {
  const lines: unknown[][] = []
  return { lines, log: (...data) => lines.push(data) }
}

Deno.test('a failure is logged by status and error code only', async () => {
  const { lines, log } = capture()
  const response = respond(
    { ok: false, error: 'fiscal_environment_mismatch', message: '12345678000199', cnpj: '1' },
    422,
    log,
  )
  assertEquals(response.status, 422)
  assertEquals(lines, [['nfce responded', 422, 'fiscal_environment_mismatch']])
  assertEquals((await response.json()).error, 'fiscal_environment_mismatch')
})

Deno.test('a business refusal answered with 200 is logged too', () => {
  const { lines, log } = capture()
  respond({ ok: false, error: 'not_allowed' }, 200, log)
  assertEquals(lines, [['nfce responded', 200, 'not_allowed']])
})

Deno.test('a failure without a code is logged as unknown', () => {
  const { lines, log } = capture()
  respond({ ok: false }, 500, log)
  assertEquals(lines, [['nfce responded', 500, 'unknown']])
})

Deno.test('a success is not logged', () => {
  const { lines, log } = capture()
  respond({ ok: true, protocol: '1' }, 200, log)
  assertEquals(lines, [])
})
