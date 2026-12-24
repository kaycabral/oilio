import {
  createFakeSefaz,
  describeError,
  DISTRIBUTION_BLOCKED,
  DistributionClient,
  isTransportFailure,
  ManifestationClient,
} from '@cbrl/dfe'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  documentRow,
  fakeInboundInvoices,
  type InboundClaim,
  type InboundStore,
  manifestRows,
  syncInbound,
  unansweredRows,
} from './inbound.ts'
import { openSefaz, type Outcome, rpc, type Secrets, type SefazSession } from './session.ts'

export interface InboundSyncBody {
  readonly action: 'dfe-sync'
  readonly orgId: string
  readonly unitId: string
  readonly accessKey?: string
}

interface Recipient {
  readonly cnpj: string
  readonly state: string
  readonly environment: 'homologation' | 'production'
}

async function recipientOf(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
): Promise<Recipient | null> {
  const [{ data: unit }, { data: settings }] = await Promise.all([
    service
      .from('units')
      .select('fiscal, address')
      .eq('org_id', orgId)
      .eq('id', unitId)
      .maybeSingle(),
    service
      .from('unit_nfce_settings')
      .select('environment')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .maybeSingle(),
  ])
  const cnpj = String(unit?.fiscal?.taxId ?? '').replace(/\D/g, '')
  const state = String(unit?.address?.state ?? '')
  if (!/^\d{14}$/.test(cnpj) || !/^[A-Z]{2}$/.test(state) || !settings) return null
  return { cnpj, state, environment: settings.environment }
}

async function openInbound(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
  recipient: Recipient,
): Promise<SefazSession> {
  return await openSefaz(
    await rpc<Secrets>(service, 'nfce_secrets', { p_org_id: orgId, p_unit_id: unitId }),
    recipient.environment,
    () => Promise.resolve(recipient.cnpj),
    async (cnpj) =>
      createFakeSefaz({
        inbound: fakeInboundInvoices(cnpj),
        manifested: await rpc<string[]>(service, 'inbound_manifested_keys', {
          p_org_id: orgId,
          p_unit_id: unitId,
        }),
      }),
  )
}

/**
 * Downloads the unit's purchase invoices. Reached by the hourly cron (dispatch
 * token) or by an owner or manager (checked by `authorize_inbound_nfe` before).
 */
export async function inboundSync(
  service: SupabaseClient,
  body: InboundSyncBody,
): Promise<Outcome> {
  if (body.accessKey !== undefined && !/^\d{44}$/.test(body.accessKey)) {
    return { ok: false, error: 'invalid_request' }
  }
  const recipient = await recipientOf(service, body.orgId, body.unitId)
  if (!recipient) return { ok: false, error: 'unit_fiscal_incomplete' }
  const args = { p_org_id: body.orgId, p_unit_id: body.unitId }
  const store: InboundStore = {
    claim: () =>
      rpc<InboundClaim>(service, 'inbound_dfe_claim', { ...args, p_cnpj: recipient.cnpj }),
    progress: (progress) =>
      rpc(service, 'inbound_dfe_progress', {
        ...args,
        p_ult_nsu: progress.ultNsu,
        p_max_nsu: progress.maxNsu,
        p_cstat: progress.cstat,
        p_message: progress.message,
        p_error: progress.error,
        p_wait: progress.wait,
        p_done: progress.done,
      }),
    store: (documents) => rpc(service, 'inbound_dfe_store', { ...args, p_documents: documents }),
  }
  try {
    const outcome = await syncInbound(
      store,
      async () => {
        const session = await openInbound(service, body.orgId, body.unitId, recipient)
        const distribution = new DistributionClient({
          environment: recipient.environment,
          fetch: session.fetch,
          state: recipient.state,
          cnpj: recipient.cnpj,
        })
        return {
          distribution: {
            byNsu: (lastNsu) => distribution.byNsu(lastNsu),
            byAccessKey: (accessKey) => distribution.byAccessKey(accessKey),
          },
          close: session.close,
        }
      },
      body.accessKey ? { accessKey: body.accessKey } : {},
    )
    if (!outcome.ok || outcome.cstat === DISTRIBUTION_BLOCKED || body.accessKey) return outcome
    const autoCiencia = await autoManifest(service, body.orgId, body.unitId, recipient)
    const full = await fetchFull(service, store, body.orgId, body.unitId, recipient)
    return { ...outcome, documents: outcome.documents + full, autoCiencia }
  } catch (error) {
    if (isTransportFailure(error)) return { ok: false, error: 'sefaz_unavailable' }
    throw error
  }
}

async function sendManifest(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
  recipient: Recipient,
  toSend: readonly string[],
): Promise<Outcome> {
  let session: SefazSession | null = null
  try {
    session = await openInbound(service, orgId, unitId, recipient)
    const client = new ManifestationClient({
      environment: recipient.environment,
      certificate: session.certificate,
      fetch: session.fetch,
      recipient: recipient.cnpj,
    })
    const answer = await client.manifest(toSend, 'awareness')
    await rpc(service, 'inbound_manifest_finish', {
      p_org_id: orgId,
      p_results: manifestRows(answer.results),
    })
    return {
      ok: true,
      results: answer.results.map(({ accessKey, status, code, message }) => ({
        accessKey,
        status,
        code,
        message,
      })),
    }
  } catch (error) {
    await rpc(service, 'inbound_manifest_finish', {
      p_org_id: orgId,
      p_results: unansweredRows(toSend, isTransportFailure(error) ? 'sefaz_unavailable' : 'failed'),
    })
    if (isTransportFailure(error)) return { ok: false, error: 'sefaz_unavailable' }
    throw error
  } finally {
    session?.close()
  }
}

const AUTO_BATCHES_PER_RUN = 5
const FULL_FETCHES_PER_RUN = 20

/**
 * Brings the full `nfeProc` of keys whose ciência is registered but that are
 * still summaries, by `consChNFe`, in the same run: one query per key per run
 * (well under the 20 per hour per key) and at most 20 per run. A 656 stops at
 * once and waits the hour like the distribution; a key still answered as a
 * summary is tried again on the next run.
 */
async function fetchFull(
  service: SupabaseClient,
  store: InboundStore,
  orgId: string,
  unitId: string,
  recipient: Recipient,
): Promise<number> {
  const keys = await rpc<string[]>(service, 'inbound_pending_full_keys', {
    p_org_id: orgId,
    p_unit_id: unitId,
    p_limit: FULL_FETCHES_PER_RUN,
  })
  if (keys.length === 0) return 0
  let stored = 0
  let session: SefazSession | null = null
  try {
    session = await openInbound(service, orgId, unitId, recipient)
    const distribution = new DistributionClient({
      environment: recipient.environment,
      fetch: session.fetch,
      state: recipient.state,
      cnpj: recipient.cnpj,
    })
    for (const key of keys) {
      const result = await distribution.byAccessKey(key)
      if (result.code === DISTRIBUTION_BLOCKED) {
        await store.progress({
          ultNsu: null,
          maxNsu: null,
          cstat: result.code,
          message: result.message,
          error: null,
          wait: true,
          done: true,
        })
        break
      }
      const rows = (await Promise.all(result.documents.map(documentRow))).filter(
        (row): row is Record<string, unknown> => row !== null && row.kind === 'full',
      )
      if (rows.length > 0) await store.store(rows)
      stored += rows.length
    }
  } catch (error) {
    console.error('full download failed', describeError(error))
  } finally {
    session?.close()
  }
  return stored
}

/**
 * Registers Ciência da Operação (210210) for new summaries, part of the sync
 * unless the internal `inbound_nfe_auto_ciencia` holds it off: after a sync
 * that was not blocked, in batches of up to 20 keys; `fetchFull` then brings
 * the full XMLs in the same run. Stops at the first failed batch.
 */
async function autoManifest(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
  recipient: Recipient,
): Promise<number> {
  let sent = 0
  for (let batch = 0; batch < AUTO_BATCHES_PER_RUN; batch += 1) {
    const keys = await rpc<string[]>(service, 'inbound_auto_manifest_claim', {
      p_org_id: orgId,
      p_unit_id: unitId,
    })
    if (keys.length === 0) break
    const outcome = await sendManifest(service, orgId, unitId, recipient, keys).catch(
      (error: unknown) => {
        console.error('auto ciência failed', describeError(error))
        return { ok: false }
      },
    )
    sent += keys.length
    if (!outcome.ok) break
  }
  return sent
}
