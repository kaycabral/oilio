import {
  createFakeSefaz,
  DistributionClient,
  type DistributionResult,
  gunzipBase64,
} from '@cbrl/dfe'
import { assert, assertEquals, assertRejects } from '@std/assert'
import {
  type Distribution,
  fakeInboundInvoices,
  type InboundClaim,
  type InboundProgress,
  type InboundStore,
  manifestRows,
  MAX_ROUNDS,
  syncInbound,
  unansweredRows,
} from './inbound.ts'

const CNPJ = '11222333000181'
const NOW = () => new Date('2026-12-22T12:00:00Z')

function memoryStore(claim: InboundClaim) {
  const progress: InboundProgress[] = []
  const rows: Record<string, unknown>[] = []
  const store: InboundStore = {
    claim: () => Promise.resolve(claim),
    progress: (entry) => {
      progress.push(entry)
      return Promise.resolve()
    },
    store: (documents) => {
      rows.push(...documents)
      return Promise.resolve()
    },
  }
  return { store, progress, rows }
}

function open(fetch = createFakeSefaz({ inbound: fakeInboundInvoices(CNPJ) })) {
  const client = new DistributionClient({
    environment: 'homologation',
    fetch,
    state: 'AM',
    cnpj: CNPJ,
  })
  let closed = 0
  return {
    closed: () => closed,
    open: () =>
      Promise.resolve({
        distribution: {
          byNsu: (nsu: string) => client.byNsu(nsu),
          byAccessKey: (key: string) => client.byAccessKey(key),
        },
        close: () => {
          closed += 1
        },
      }),
  }
}

Deno.test('inbound: no claim, no call to SEFAZ', async () => {
  for (const claim of [
    { status: 'disabled' },
    { status: 'running' },
    { status: 'wait', next_allowed_at: '2026-12-22T13:00:00Z' },
  ] as const) {
    const { store, progress } = memoryStore(claim)
    let opened = false
    const outcome = await syncInbound(store, () => {
      opened = true
      throw new Error('must not open')
    })
    assertEquals(outcome.ok, false)
    assertEquals(opened, false)
    assertEquals(progress, [])
  }
})

Deno.test('inbound: summaries are stored and a drained queue waits one hour', async () => {
  const { store, progress, rows } = memoryStore({ status: 'ok', ult_nsu: '000000000000000' })
  const session = open()
  const outcome = await syncInbound(store, session.open, { now: NOW })
  assertEquals(outcome, {
    ok: true,
    documents: 2,
    cstat: 138,
    nextAllowedAt: '2026-12-22T13:00:00.000Z',
  })
  assertEquals(progress.length, 1)
  assertEquals(progress[0].wait, true)
  assertEquals(progress[0].done, true)
  assertEquals(progress[0].ultNsu, '000000000000002')
  assertEquals(
    rows.map((row) => row.kind),
    ['summary', 'summary'],
  )
  assertEquals(rows[0].total_cents, 12 * 3250 + 6 * 1890)
  assertEquals(rows[0].issuer_name, 'DISTRIBUIDORA EXEMPLO LTDA')
  assert((await gunzipBase64(String(rows[0].xml_gzip))).startsWith('<resNFe'))
  assertEquals(session.closed(), 1)
})

Deno.test('inbound: after ciência the full invoice comes with its items', async () => {
  const [first] = fakeInboundInvoices(CNPJ)
  const { store, rows } = memoryStore({ status: 'ok', ult_nsu: '000000000000002' })
  await syncInbound(
    store,
    open(createFakeSefaz({ inbound: fakeInboundInvoices(CNPJ), manifested: [first.accessKey] }))
      .open,
  )
  assertEquals(rows.length, 1)
  assertEquals(rows[0].kind, 'full')
  assertEquals(rows[0].access_key, first.accessKey)
  const items = rows[0].items as Record<string, unknown>[]
  assertEquals(
    items.map((item) => item.gtin),
    ['7891234567895', null],
  )
  assertEquals(items[0].ncm, '27101932')
  assertEquals(items[0].quantity, '12.0000')
})

Deno.test('inbound: 656 stops at once and waits', async () => {
  const { store, progress } = memoryStore({ status: 'ok', ult_nsu: '000000000000000' })
  const outcome = await syncInbound(
    store,
    open(createFakeSefaz({ distributionBlocked: true })).open,
  )
  assertEquals(outcome.ok && outcome.cstat, 656)
  assertEquals(progress.length, 1)
  assertEquals(progress[0].wait, true)
})

Deno.test('inbound: pages until maxNSU, capped by MAX_ROUNDS', async () => {
  let calls = 0
  const page = (nsu: number): DistributionResult => ({
    code: 138,
    message: 'ok',
    lastNsu: String(nsu).padStart(15, '0'),
    maxNsu: String(1000).padStart(15, '0'),
    documents: [],
  })
  const distribution: Distribution = {
    byNsu: (last) => {
      calls += 1
      return Promise.resolve(page(Number(last) + 50))
    },
    byAccessKey: () => Promise.reject(new Error('unused')),
  }
  const { store, progress } = memoryStore({ status: 'ok', ult_nsu: '000000000000000' })
  const outcome = await syncInbound(store, () => Promise.resolve({ distribution, close: () => {} }))
  assertEquals(calls, 20)
  assertEquals(outcome.ok && outcome.nextAllowedAt !== undefined, true)
  assertEquals(progress.at(-1)?.ultNsu, '000000000001000')
  assert(progress.slice(0, -1).every((entry) => !entry.wait && !entry.done))

  calls = 0
  const endless: Distribution = {
    ...distribution,
    byNsu: () => {
      calls += 1
      return Promise.resolve({ ...page(calls), maxNsu: '999999999999999' })
    },
  }
  const second = memoryStore({ status: 'ok', ult_nsu: '000000000000000' })
  await syncInbound(second.store, () => Promise.resolve({ distribution: endless, close: () => {} }))
  assertEquals(calls, MAX_ROUNDS)
  assertEquals(second.progress.at(-1)?.done, true)
  assertEquals(second.progress.at(-1)?.wait, false)
})

Deno.test('inbound: a failure releases the lease and is rethrown', async () => {
  const { store, progress } = memoryStore({ status: 'ok', ult_nsu: '000000000000000' })
  const distribution: Distribution = {
    byNsu: () => Promise.reject(new TypeError('error sending request: down')),
    byAccessKey: () => Promise.reject(new Error('unused')),
  }
  await assertRejects(() =>
    syncInbound(store, () => Promise.resolve({ distribution, close: () => {} })),
  )
  assertEquals(progress.length, 1)
  assertEquals(progress[0].done, true)
  assertEquals(progress[0].wait, false)
})

Deno.test('inbound: one key by consChNFe does not move the NSU', async () => {
  const [first] = fakeInboundInvoices(CNPJ)
  const { store, progress, rows } = memoryStore({ status: 'ok', ult_nsu: '000000000000002' })
  await syncInbound(store, open().open, { accessKey: first.accessKey })
  assertEquals(rows.length, 1)
  assertEquals(progress[0].ultNsu, null)
  assertEquals(progress[0].done, true)
})

Deno.test('inbound: manifestation rows', () => {
  assertEquals(
    manifestRows([
      { accessKey: 'k', status: 'registered', code: 135, message: 'ok', protocol: '1' },
    ]),
    [
      {
        access_key: 'k',
        status: 'registered',
        code: 135,
        message: 'ok',
        protocol: '1',
        registered_at: null,
      },
    ],
  )
  assertEquals(unansweredRows(['k'], 'sefaz_unavailable')[0].status, 'rejected')
})

Deno.test('inbound: fake invoices are stable NF-e keys for the recipient', () => {
  const keys = fakeInboundInvoices(CNPJ).map((invoice) => invoice.accessKey)
  assertEquals(
    keys,
    fakeInboundInvoices(CNPJ).map((invoice) => invoice.accessKey),
  )
  assert(keys.every((key) => key.length === 44 && key.slice(20, 22) === '55'))
})
