import { assertEquals } from '@std/assert'
import {
  feedHash,
  MIN_INTERVAL_MS,
  NCM_SOURCE_URL,
  type NcmCode,
  parseNcmFeed,
  syncNcm,
} from './ncm.ts'

const FEED =
  '\uFEFF' +
  JSON.stringify({
    Data_Ultima_Atualizacao_NCM: 'Vigente em 26/12/2026',
    Ato: 'Resolução Gecex nº 948/2026',
    Nomenclaturas: [
      {
        Codigo: '01',
        Descricao: 'Animais vivos.',
        Data_Inicio: '01/04/2022',
        Data_Fim: '31/12/9999',
      },
      {
        Codigo: '0101.29.00',
        Descricao: '-- Outros',
        Data_Inicio: '01/04/2022',
        Data_Fim: '31/12/9999',
        Tipo_Ato_Ini: 'Res Gecex',
        Numero_Ato_Ini: '272',
        Ano_Ato_Ini: '2021',
      },
      {
        Codigo: '0101.21.00',
        Descricao: '-- Reprodutores',
        Data_Inicio: '01/04/2022',
        Data_Fim: '30/06/2027',
      },
      { Codigo: '0101.30.00', Descricao: '', Data_Inicio: '01/04/2022', Data_Fim: '31/12/9999' },
      null,
    ],
  })

Deno.test('the feed keeps only 8-digit codes, sorted, with ISO dates and the act', () => {
  assertEquals(parseNcmFeed(FEED), {
    version: 'Vigente em 26/12/2026 · Resolução Gecex nº 948/2026',
    codes: [
      {
        code: '01012100',
        description: '-- Reprodutores',
        validFrom: '2022-04-01',
        validTo: '2027-06-30',
        act: null,
      },
      {
        code: '01012900',
        description: '-- Outros',
        validFrom: '2022-04-01',
        validTo: null,
        act: 'Res Gecex 272/2021',
      },
    ],
  })
})

Deno.test('a feed without nomenclatures or version is refused', () => {
  let message = ''
  try {
    parseNcmFeed('{"foo":1}')
  } catch (error) {
    message = (error as Error).message
  }
  assertEquals(message, 'ncm_feed_without_nomenclaturas')
  try {
    parseNcmFeed('{"Nomenclaturas":[]}')
  } catch (error) {
    message = (error as Error).message
  }
  assertEquals(message, 'ncm_feed_without_version')
})

Deno.test('the hash follows the content', async () => {
  const code: NcmCode = {
    code: '01012900',
    description: 'x',
    validFrom: '2022-04-01',
    validTo: null,
    act: null,
  }
  assertEquals(await feedHash([code]), await feedHash([{ ...code }]))
  assertEquals(
    (await feedHash([code])) === (await feedHash([{ ...code, description: 'y' }])),
    false,
  )
})

function deps(overrides: { last?: Date | null; response?: Response; applyError?: string }) {
  const applied: string[] = []
  const failures: string[] = []
  const fetched: string[] = []
  return {
    applied,
    failures,
    fetched,
    deps: {
      fetch: (input: string) => {
        fetched.push(input)
        return Promise.resolve(overrides.response ?? new Response(FEED))
      },
      lastSyncedAt: () => Promise.resolve(overrides.last ?? null),
      apply: (version: string, _hash: string, codes: NcmCode[]) => {
        if (overrides.applyError) return Promise.reject(new Error(overrides.applyError))
        applied.push(`${version}:${codes.length}`)
        return Promise.resolve({ status: 'applied' })
      },
      recordFailure: (error: string) => {
        failures.push(error)
        return Promise.resolve()
      },
      now: () => 10 * MIN_INTERVAL_MS,
    },
  }
}

Deno.test('a sync downloads the official feed and applies it', async () => {
  const run = deps({})
  assertEquals(await syncNcm(run.deps), { ok: true, result: { status: 'applied' } })
  assertEquals(run.fetched, [NCM_SOURCE_URL])
  assertEquals(run.applied, ['Vigente em 26/12/2026 · Resolução Gecex nº 948/2026:2'])
})

Deno.test('a sync right after another is refused without downloading', async () => {
  const run = deps({ last: new Date(10 * MIN_INTERVAL_MS - 1000) })
  assertEquals(await syncNcm(run.deps), { ok: false, error: 'too_soon' })
  assertEquals(run.fetched, [])
})

Deno.test('a source or database failure is recorded', async () => {
  const http = deps({ response: new Response('down', { status: 503 }) })
  assertEquals(await syncNcm(http.deps), {
    ok: false,
    error: 'sync_failed',
    detail: 'ncm_feed_http_503',
  })
  assertEquals(http.failures, ['ncm_feed_http_503'])
  const db = deps({ applyError: 'boom' })
  assertEquals(await syncNcm(db.deps), { ok: false, error: 'sync_failed', detail: 'boom' })
})
