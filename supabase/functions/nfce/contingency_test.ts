import {
  CertificateError,
  createFakeSefaz,
  createTestCertificate,
  NfceClient,
  SefazHttpError,
} from '@cbrl/dfe'
import { assert, assertEquals, assertFalse } from '@std/assert'
import {
  CONTINGENCY_REASON,
  isParalyzed,
  isSefazUnavailable,
  issueOffline,
  type RetryJob,
  runRetryQueue,
  type Store,
  transmit,
} from './contingency.ts'
import { reservation } from './fixtures_test_data.ts'
import { InvoiceInputError } from './invoice.ts'
import { withoutAuthorization } from './session.ts'

const CNPJ = '11222333000181'
const CSC = { id: '000001', secret: 'A1B2C3D4E5F6G7H8I9J0K1L2M3N4O5P6Q7R8' }

function recorder(answers: Record<string, unknown> = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = []
  const store: Store = (name, args) => {
    calls.push({ name, args })
    return Promise.resolve(answers[name] ?? null)
  }
  return { calls, store }
}

async function client(fetch = createFakeSefaz(), since?: Date) {
  return new NfceClient({
    state: 'AM',
    environment: 'homologation',
    certificate: await createTestCertificate({ cnpj: CNPJ }),
    fetch,
    software: { name: 'Oilio', version: '1.0' },
    qrCodeVersion: 2,
    csc: CSC,
    contingency: since ? { type: 'offline', since, reason: CONTINGENCY_REASON } : undefined,
  })
}

const sale = { ...reservation, settings: { ...reservation.settings, cscId: CSC.id } }

async function offlineJob(): Promise<{ job: RetryJob; danfe: string }> {
  const since = new Date()
  const { calls, store } = recorder()
  const outcome = await issueOffline(store, await client(undefined, since), 'org', sale, since)
  assertEquals(outcome, { ok: true, documentId: 'doc', contingency: true })
  const args = calls[0].args
  return {
    danfe: String(args.p_danfe_html),
    job: {
      orgId: 'org',
      documentId: 'doc',
      unitId: 'unit-a',
      status: 'contingency',
      environment: 'homologation',
      accessKey: String(args.p_access_key),
      originalAccessKey: null,
      originalXml: null,
      totalCents: Number(args.p_total_cents),
      xml: String(args.p_xml),
      state: 'AM',
      cnpj: CNPJ,
    },
  }
}

Deno.test('only an unreachable SEFAZ triggers contingency', () => {
  assert(isSefazUnavailable(new TypeError('network')))
  assert(isSefazUnavailable(new TypeError('error sending request for url (https://hom.svc)')))
  assertFalse(
    isSefazUnavailable(new TypeError("Cannot read properties of undefined (reading 'x')")),
  )
  assert(isSefazUnavailable(new SefazHttpError(503, '')))
  assertFalse(isSefazUnavailable(new SefazHttpError(403, '')))
  assertFalse(isSefazUnavailable(new InvoiceInputError('no_products')))
  assertFalse(isSefazUnavailable(new CertificateError('certificate_invalid')))
  assert(isParalyzed(108) && isParalyzed(109) && !isParalyzed(100))
})

Deno.test('the fake outage refuses authorization only', async () => {
  const offline = await client(withoutAuthorization(createFakeSefaz()))
  const built = await offline.build(
    (await import('./invoice.ts')).toConsumerInvoice(sale, new Date()),
  )
  let failed = false
  try {
    await offline.send(built)
  } catch (error) {
    failed = isSefazUnavailable(error)
  }
  assert(failed)
})

Deno.test('an offline invoice has emission type 9 and a contingency DANFCE', async () => {
  const { job, danfe } = await offlineJob()
  assertEquals(job.accessKey[34], '9')
  assert(danfe.includes('CONTINGÊNCIA'))
})

Deno.test('the queue transmits a contingency invoice and stores the protocol', async () => {
  const { job } = await offlineJob()
  const { calls, store } = recorder()
  const outcome = await transmit(store, await client(), job)
  assert(outcome.ok)
  assertEquals(
    calls.map((call) => [call.name, call.args.p_status]),
    [['nfce_finish', 'authorized']],
  )
  assert(String(calls[0].args.p_xml).includes('<protNFe'))
})

Deno.test('a paralyzed SEFAZ keeps the invoice queued', async () => {
  const { job } = await offlineJob()
  const { calls, store } = recorder()
  const paralyzed = createFakeSefaz({ reject: () => ({ code: 108, message: 'Paralisado' }) })
  const outcome = await transmit(store, await client(paralyzed), job)
  assertEquals(outcome.error, 'sefaz_unavailable')
  assertEquals(calls, [])
})

Deno.test('the queue drains what it takes and survives a failing job', async () => {
  const { job } = await offlineJob()
  const broken = { ...job, documentId: 'broken' }
  const { store } = recorder({ nfce_retry_take: [broken, job] })
  const fake = await client()
  const outcome = await runRetryQueue(store, (next) =>
    next.documentId === 'broken'
      ? Promise.reject(new Error('certificate_missing'))
      : Promise.resolve({ client: fake, close: () => {} }),
  )
  assertEquals(outcome, { ok: true, taken: 2, authorized: 1 })
})
