import {
  buildAccessKey,
  type DistributedDocument,
  type DistributionResult,
  type FakeInboundInvoice,
  gzipBase64,
  isDistributionDrained,
  type ManifestationResult,
} from '@cbrl/dfe'

/**
 * Notas de compra: NF-e addressed to a unit's CNPJ, read from the Ambiente
 * Nacional distribution service (NT 2014.002). The service blocks the CNPJ for
 * an hour when asked too often (cStat 656), so a run only starts after a claim
 * in the database, which holds the switch, the hour of wait and a lease per
 * CNPJ; any answer other than "documents found" ends the run and waits an hour.
 */

export const MAX_ROUNDS = 40
const FOUND = 138

export type InboundClaim =
  | { readonly status: 'ok'; readonly ult_nsu: string }
  | { readonly status: 'wait'; readonly next_allowed_at: string }
  | { readonly status: 'running' | 'disabled' }

export interface InboundProgress {
  readonly ultNsu: string | null
  readonly maxNsu: string | null
  readonly cstat: number | null
  readonly message: string | null
  readonly error: string | null
  readonly wait: boolean
  readonly done: boolean
}

export interface InboundStore {
  readonly claim: () => Promise<InboundClaim>
  readonly progress: (progress: InboundProgress) => Promise<void>
  readonly store: (documents: readonly Record<string, unknown>[]) => Promise<void>
}

export interface Distribution {
  readonly byNsu: (lastNsu: string) => Promise<DistributionResult>
  readonly byAccessKey: (accessKey: string) => Promise<DistributionResult>
}

export type SyncOutcome =
  | {
      readonly ok: true
      readonly documents: number
      readonly cstat: number | null
      readonly nextAllowedAt?: string
    }
  | { readonly ok: false; readonly error: string; readonly nextAllowedAt?: string }

/** The row sent to `inbound_dfe_store` for one distributed document, or null to skip it. */
export async function documentRow(
  document: DistributedDocument,
): Promise<Record<string, unknown> | null> {
  if (document.kind === 'other') return null
  const base = {
    kind: document.kind,
    nsu: document.nsu.padStart(15, '0'),
    access_key: document.accessKey,
    xml_gzip: await gzipBase64(document.xml),
  }
  if (document.kind === 'event') {
    return {
      ...base,
      event_type: document.eventType,
      sequence: document.sequence,
      description: document.description ?? null,
      protocol: document.protocol ?? null,
      registered_at: document.registeredAt ?? null,
    }
  }
  const common = {
    ...base,
    issuer_cnpj: document.issuerCnpj ?? document.issuerCpf ?? null,
    issuer_name: document.issuerName,
    issued_at: document.issuedAt || null,
    total_cents: document.totalCents,
    protocol: document.protocol ?? null,
  }
  if (document.kind === 'summary') return { ...common, situation: String(document.situation) }
  return {
    ...common,
    situation: '1',
    items: document.items.map((item) => ({
      line: item.line,
      code: item.code,
      description: item.description,
      gtin: item.gtin ?? null,
      ncm: item.ncm ?? null,
      cest: item.cest ?? null,
      cfop: item.cfop ?? null,
      unit: item.unit,
      quantity: item.quantity,
      unit_value: item.unitPrice,
      total_cents: item.totalCents,
    })),
  }
}

function plusHour(now: Date): string {
  return new Date(now.getTime() + 3_600_000).toISOString()
}

/**
 * One run of the distribution for a unit: by NSU from the stored position until
 * the queue is drained (or `MAX_ROUNDS` answers), or a single key with
 * `accessKey`. Every answer is stored before the next question.
 */
export async function syncInbound(
  store: InboundStore,
  open: () => Promise<{ distribution: Distribution; close: () => void }>,
  options: { readonly accessKey?: string; readonly now?: () => Date } = {},
): Promise<SyncOutcome> {
  const now = options.now ?? (() => new Date())
  const claim = await store.claim()
  if (claim.status === 'wait') {
    return { ok: false, error: 'wait', nextAllowedAt: claim.next_allowed_at }
  }
  if (claim.status !== 'ok') return { ok: false, error: claim.status }

  let session: { distribution: Distribution; close: () => void } | null = null
  let lastNsu = claim.ult_nsu
  let documents = 0
  try {
    session = await open()
    for (let round = 1; round <= MAX_ROUNDS; round += 1) {
      const result = options.accessKey
        ? await session.distribution.byAccessKey(options.accessKey)
        : await session.distribution.byNsu(lastNsu)
      const rows = (await Promise.all(result.documents.map(documentRow))).filter(
        (row): row is Record<string, unknown> => row !== null,
      )
      if (rows.length > 0) await store.store(rows)
      documents += rows.length
      const wait = result.code !== FOUND || (!options.accessKey && isDistributionDrained(result))
      const done = wait || Boolean(options.accessKey) || round === MAX_ROUNDS
      await store.progress({
        ultNsu: options.accessKey ? null : result.lastNsu,
        maxNsu: options.accessKey ? null : result.maxNsu,
        cstat: result.code,
        message: result.message,
        error: null,
        wait,
        done,
      })
      if (done) {
        return {
          ok: true,
          documents,
          cstat: result.code,
          ...(wait ? { nextAllowedAt: plusHour(now()) } : {}),
        }
      }
      lastNsu = result.lastNsu
    }
    return { ok: true, documents, cstat: null }
  } catch (error) {
    await store.progress({
      ultNsu: null,
      maxNsu: null,
      cstat: null,
      message: null,
      error: error instanceof Error ? `${error.name}: ${error.message}` : 'unknown',
      wait: false,
      done: true,
    })
    throw error
  } finally {
    session?.close()
  }
}

/** Rows for `inbound_manifest_finish`. */
export function manifestRows(results: readonly ManifestationResult[]): Record<string, unknown>[] {
  return results.map((result) => ({
    access_key: result.accessKey,
    status: result.status,
    code: result.code,
    message: result.message,
    protocol: result.protocol ?? null,
    registered_at: result.registeredAt ?? null,
  }))
}

/** Every key answered as rejected, when SEFAZ could not be reached; they may be asked again. */
export function unansweredRows(keys: readonly string[], error: string): Record<string, unknown>[] {
  return keys.map((access_key) => ({ access_key, status: 'rejected', code: null, message: error }))
}

const FAKE_ISSUER = { cnpj: '11444777000161', name: 'DISTRIBUIDORA EXEMPLO LTDA' }

/**
 * Purchase invoices the local fake SEFAZ delivers to a recipient: fixed for a
 * CNPJ, so a stateless function rebuilds the same feed on every request.
 */
export function fakeInboundInvoices(recipientCnpj: string): FakeInboundInvoice[] {
  const issued = ['2026-12-15T09:30:00-04:00', '2026-12-18T14:10:00-04:00']
  const keyOf = (index: number) =>
    buildAccessKey({
      stateCode: 13,
      issuedAt: issued[index],
      cnpj: FAKE_ISSUER.cnpj,
      model: 55,
      series: 1,
      number: 1000 + index,
      emissionType: 1,
      randomCode: recipientCnpj.slice(0, 8),
    })
  return [
    {
      accessKey: keyOf(0),
      issuerCnpj: FAKE_ISSUER.cnpj,
      issuerName: FAKE_ISSUER.name,
      recipientCnpj,
      issuedAt: issued[0],
      items: [
        {
          code: 'OL-5W30',
          description: 'OLEO MOTOR 5W30 SINTETICO 1L',
          gtin: '7891234567895',
          ncm: '27101932',
          cest: '0600700',
          cfop: '5405',
          unit: 'UN',
          quantity: 12,
          unitPriceCents: 3250,
        },
        {
          code: 'FLT-01',
          description: 'FILTRO DE OLEO',
          ncm: '84212300',
          cfop: '5102',
          unit: 'UN',
          quantity: 6,
          unitPriceCents: 1890,
        },
      ],
    },
    {
      accessKey: keyOf(1),
      issuerCnpj: FAKE_ISSUER.cnpj,
      issuerName: FAKE_ISSUER.name,
      recipientCnpj,
      issuedAt: issued[1],
      items: [
        {
          code: 'SH-500',
          description: 'SHAMPOO AUTOMOTIVO 500ML',
          gtin: '7896543210982',
          ncm: '34022000',
          cfop: '5102',
          unit: 'UN',
          quantity: 10,
          unitPriceCents: 1500,
        },
      ],
    },
  ]
}
