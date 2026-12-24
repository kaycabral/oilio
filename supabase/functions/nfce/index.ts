import {
  attachProtocol,
  CertificateError,
  describeError,
  type Fetch,
  isAuthorizedCode,
  isTransportFailure,
  NfceClient,
  type NfceClientOptions,
  renderDanfe,
} from '@cbrl/dfe'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { danfeOptions, orgLogo } from './brand.ts'
import { cancelInvoice } from './cancellation.ts'
import {
  buildInvoice,
  CONTINGENCY_REASON,
  isParalyzed,
  isSefazUnavailable,
  issueOffline,
  type RetryJob,
  runRetryQueue,
  type Store,
  transmit,
} from './contingency.ts'
import { type GtinClaim, lookupGtins, validGtins } from './gtin.ts'
import { inboundSync, type InboundSyncBody } from './inbound_actions.ts'
import { InvoiceInputError, type Reservation } from './invoice.ts'
import { nfeAction, type NfeBody } from './nfe.ts'
import { skippingBurnedNumbers } from './numbering.ts'
import { lookupCompany, recordRegistry } from './registry.ts'
import { respond } from './response.ts'
import {
  openSefaz,
  type Outcome,
  readCertificate,
  rpc,
  RpcError,
  type Secrets,
  type SefazSession,
  SOFTWARE,
  TECHNICAL_CONTACT,
  unitCnpj,
} from './session.ts'

/**
 * NFC-e for the app's units. The app calls it with the signed-in user's JWT:
 * permission checks and number reservation run as that user (RPCs), and only
 * the secrets and the results go through the service role.
 *
 * Actions: `certificate` (store the unit's A1), `issue` (invoice a closed
 * order), `cancel` (cancel an authorized invoice) and `void` (inutilizar a
 * range of skipped numbers), `retransmit` (send a contingency invoice now),
 * `registry` (look the unit's IE up at the SEFAZ again, see registry.ts),
 * `company_registry` (a customer's IE, with the issuing unit's certificate).
 * The `nfe_*` actions handle NF-e (model 55), see nfe.ts. A request with the
 * dispatch token (pg_cron through pg_net) drains the retry queue, see
 * contingency.ts. `dfe-sync` downloads purchase invoices
 * (notas de compra), see inbound.ts.
 */

const QR_CODE_VERSION = Deno.env.get('NFCE_QRCODE_VERSION') === '2' ? 2 : 3
const NOT_FOUND = 217

type Body =
  | {
      readonly action: 'certificate'
      readonly orgId: string
      readonly unitId: string
      readonly pfxBase64: string
      readonly password: string
    }
  | {
      readonly action: 'issue'
      readonly orgId: string
      readonly orderId: string
      readonly buyerTaxId?: string | null
    }
  | {
      readonly action: 'cancel'
      readonly orgId: string
      readonly documentId: string
      readonly reason: string
    }
  | {
      readonly action: 'void'
      readonly orgId: string
      readonly unitId: string
      readonly series: number
      readonly firstNumber: number
      readonly lastNumber: number
      readonly reason: string
    }
  | {
      readonly action: 'registry'
      readonly orgId: string
      readonly unitId: string
    }
  | {
      readonly action: 'company_registry'
      readonly orgId: string
      readonly unitId: string
      readonly cnpj: string
      readonly state: string
    }
  | {
      readonly action: 'retransmit'
      readonly orgId: string
      readonly documentId: string
    }
  | NfeBody
  | InboundSyncBody

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return respond({ ok: false, error: 'method_not_allowed' }, 405)
  }
  const url = Deno.env.get('SUPABASE_URL')!
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const dispatchToken = request.headers.get('x-oilio-dispatch-token')
  if (dispatchToken) return await dispatch(service, dispatchToken, request)

  const authorization = request.headers.get('Authorization')
  if (!authorization) return respond({ ok: false, error: 'unauthorized' }, 401)
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })

  try {
    const body = (await request.json()) as Body
    switch (body.action) {
      case 'certificate':
        return respond(await storeCertificate(user, service, body))
      case 'issue':
        return respond(
          await skippingBurnedNumbers(
            () => issue(user, service, body),
            (documentId) =>
              rpc(service, 'nfce_burn_number', {
                p_org_id: body.orgId,
                p_document_id: documentId,
              }),
          ),
        )
      case 'cancel':
        return respond(await cancel(user, service, body))
      case 'void':
        return respond(await voidNumbers(user, service, body))
      case 'retransmit':
        return respond(await retransmit(user, service, body))
      case 'registry':
        return respond(await registry(user, service, body))
      case 'company_registry': {
        const lookup = await lookupCompany(user, service, body)
        return respond(lookup ? { ok: true, lookup } : { ok: false, error: 'unsupported' })
      }
      case 'dfe-sync':
        await rpc(user, 'authorize_inbound_nfe', { p_org_id: body.orgId, p_unit_id: body.unitId })
        return respond(await inboundSync(service, body))
      case 'nfe_issue':
      case 'nfe_correct':
      case 'nfe_cancel':
      case 'nfe_void':
        return respond(await nfeAction(user, service, body))
      default:
        return respond({ ok: false, error: 'unknown_action' }, 400)
    }
  } catch (error) {
    if (error instanceof RpcError) {
      return respond({ ok: false, error: error.code }, 422)
    }
    if (error instanceof InvoiceInputError || error instanceof CertificateError) {
      return respond({ ok: false, error: error.message }, 422)
    }
    console.error('nfce failed', describeError(error))
    if (isTransportFailure(error)) {
      return respond({ ok: false, error: 'sefaz_unavailable' }, 502)
    }
    return respond({ ok: false, error: 'internal_error' }, 500)
  }
})

async function storeCertificate(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<Body, { action: 'certificate' }>,
): Promise<Outcome> {
  const allowed = await rpc<boolean>(user, 'nfce_can_configure', {
    p_org_id: body.orgId,
    p_unit_id: body.unitId,
  })
  if (!allowed) return { ok: false, error: 'not_allowed' }

  const certificate = await readCertificate(body.pfxBase64, body.password)
  const now = new Date()
  if (now > certificate.notAfter) {
    return { ok: false, error: 'certificate_expired' }
  }

  const { data: unit } = await service
    .from('units')
    .select('fiscal')
    .eq('org_id', body.orgId)
    .eq('id', body.unitId)
    .single()
  const unitCnpj = String(unit?.fiscal?.taxId ?? '').replace(/\D/g, '')
  if (!certificate.cnpj || certificate.cnpj.slice(0, 8) !== unitCnpj.slice(0, 8)) {
    return { ok: false, error: 'certificate_cnpj_mismatch' }
  }

  await rpc(service, 'nfce_store_certificate', {
    p_org_id: body.orgId,
    p_unit_id: body.unitId,
    p_pfx_base64: body.pfxBase64,
    p_password: body.password,
    p_cnpj: certificate.cnpj,
    p_not_after: certificate.notAfter.toISOString(),
  })
  const registry = await recordRegistry(service, body.orgId, body.unitId).then(
    (check) => check.status,
    (error: unknown) => {
      console.warn('nfce registry record failed', describeError(error))
      return 'unavailable'
    },
  )
  return {
    ok: true,
    cnpj: certificate.cnpj,
    notAfter: certificate.notAfter.toISOString(),
    registry,
  }
}

async function registry(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<Body, { action: 'registry' }>,
): Promise<Outcome> {
  const allowed = await rpc<boolean>(user, 'nfce_can_configure', {
    p_org_id: body.orgId,
    p_unit_id: body.unitId,
  })
  if (!allowed) return { ok: false, error: 'not_allowed' }
  const check = await recordRegistry(service, body.orgId, body.unitId)
  return { ok: true, registry: check.status }
}

async function issue(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<Body, { action: 'issue' }>,
): Promise<Outcome> {
  const reservation = await rpc<Reservation>(user, 'nfce_reserve', {
    p_org_id: body.orgId,
    p_order_id: body.orderId,
    p_buyer_tax_id: body.buyerTaxId ?? null,
  })
  const { client, offline, close } = await connect(service, body.orgId, reservation)
  try {
    if (reservation.pendingAccessKey) {
      const recovered = await recover(service, client, body.orgId, reservation)
      if (recovered) return recovered
    }

    const built = await buildInvoice(client, reservation, new Date())
    await rpc(service, 'nfce_record_attempt', {
      p_org_id: body.orgId,
      p_document_id: reservation.documentId,
      p_access_key: built.accessKey,
      p_xml: built.xml,
      p_total_cents: built.totalCents,
    })

    const goOffline =
      offline && reservation.settings.offlineContingency
        ? () => {
            const since = new Date()
            return issueOffline(
              storeOf(service),
              offline(since),
              body.orgId,
              reservation,
              since,
              orgLogo(service),
            )
          }
        : null
    let result: Awaited<ReturnType<NfceClient['send']>>
    try {
      result = await client.send(built)
    } catch (error) {
      if (!isSefazUnavailable(error)) throw error
      if (goOffline) return await goOffline()
      await rpc(service, 'nfce_schedule_recovery', {
        p_org_id: body.orgId,
        p_document_id: reservation.documentId,
      })
      throw error
    }
    if (result.status !== 'authorized' && isParalyzed(result.code) && goOffline) {
      return await goOffline()
    }
    if (result.status === 'authorized') {
      return await finishAuthorized(service, body.orgId, reservation.documentId, {
        code: result.code,
        message: result.message,
        protocol: result.protocol,
        authorizedAt: result.authorizedAt,
        xml: result.xml,
      })
    }
    await rpc(service, 'nfce_finish', {
      p_org_id: body.orgId,
      p_document_id: reservation.documentId,
      p_status: result.status,
      p_code: result.code,
      p_message: result.message,
      p_protocol: null,
      p_authorized_at: null,
      p_xml: result.sentXml,
      p_danfe_html: null,
    })
    return {
      ok: false,
      error: result.status,
      code: result.code,
      message: result.message,
      documentId: reservation.documentId,
      number: reservation.number,
    }
  } finally {
    close()
  }
}

/**
 * A pending attempt whose answer was lost: SEFAZ may have authorized it. Its
 * key is queried; when authorized the stored XML gets the protocol, and when
 * SEFAZ never saw it the caller builds a fresh attempt with the same number.
 */
async function recover(
  service: SupabaseClient,
  client: NfceClient,
  orgId: string,
  reservation: Reservation,
): Promise<Outcome | null> {
  const status = await client.query(reservation.pendingAccessKey!)
  if (status.code === NOT_FOUND) return null
  if (!isAuthorizedCode(status.code) || !status.protocolXml) {
    return {
      ok: false,
      error: 'pending_unresolved',
      code: status.code,
      message: status.message,
    }
  }
  const { data } = await service
    .from('fiscal_documents')
    .select('xml')
    .eq('org_id', orgId)
    .eq('id', reservation.documentId)
    .single()
  return await finishAuthorized(service, orgId, reservation.documentId, {
    code: status.code,
    message: status.message,
    protocol: status.protocol ?? '',
    authorizedAt: status.authorizedAt ?? new Date().toISOString(),
    xml: attachProtocol(String(data?.xml ?? ''), status.protocolXml),
  })
}

async function finishAuthorized(
  service: SupabaseClient,
  orgId: string,
  documentId: string,
  result: {
    code: number
    message: string
    protocol: string
    authorizedAt: string
    xml: string
  },
): Promise<Outcome> {
  await rpc(service, 'nfce_finish', {
    p_org_id: orgId,
    p_document_id: documentId,
    p_status: 'authorized',
    p_code: result.code,
    p_message: result.message,
    p_protocol: result.protocol,
    p_authorized_at: result.authorizedAt,
    p_xml: result.xml,
    p_danfe_html: renderDanfe(result.xml, danfeOptions(await orgLogo(service)(orgId), documentId)),
  })
  return { ok: true, documentId, protocol: result.protocol }
}

async function cancel(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<Body, { action: 'cancel' }>,
): Promise<Outcome> {
  const target = await rpc<{
    documentId: string
    unitId: string
    environment: 'homologation' | 'production'
    accessKey: string
    protocol: string
    state: string
  }>(user, 'nfce_begin_cancel', {
    p_org_id: body.orgId,
    p_document_id: body.documentId,
  })

  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: body.orgId,
    p_unit_id: target.unitId,
  })
  const session = await openSefaz(secrets, target.environment, () =>
    unitCnpj(service, body.orgId, target.unitId),
  )
  try {
    const client = new NfceClient({
      state: target.state,
      environment: target.environment,
      certificate: session.certificate,
      fetch: session.fetch,
      software: SOFTWARE,
      technicalContact: TECHNICAL_CONTACT,
    })
    const result = await cancelInvoice(client, {
      accessKey: target.accessKey,
      protocol: target.protocol,
      reason: body.reason,
    })
    if (result.status !== 'cancelled') {
      await rpc(service, 'nfce_abort_cancel', {
        p_org_id: body.orgId,
        p_document_id: body.documentId,
      })
      return {
        ok: false,
        error: 'rejected',
        code: result.code,
        message: result.message,
      }
    }
    await rpc(service, 'nfce_finish_cancel', {
      p_org_id: body.orgId,
      p_document_id: body.documentId,
      p_reason: body.reason.trim(),
      p_protocol: result.protocol,
      p_xml: result.xml ?? null,
    })
    return { ok: true, protocol: result.protocol }
  } finally {
    session.close()
  }
}

async function voidNumbers(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<Body, { action: 'void' }>,
): Promise<Outcome> {
  const target = await rpc<{
    environment: 'homologation' | 'production'
    state: string
    cnpj: string
  }>(user, 'nfce_begin_void', {
    p_org_id: body.orgId,
    p_unit_id: body.unitId,
    p_series: body.series,
    p_first_number: body.firstNumber,
    p_last_number: body.lastNumber,
  })
  const reason = body.reason.trim()
  if (reason.length < 15 || reason.length > 255) {
    return { ok: false, error: 'invalid_reason' }
  }

  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: body.orgId,
    p_unit_id: body.unitId,
  })
  const session = await openSefaz(secrets, target.environment, () => Promise.resolve(target.cnpj))
  try {
    const client = new NfceClient({
      state: target.state.toUpperCase(),
      environment: target.environment,
      certificate: session.certificate,
      fetch: session.fetch,
      software: SOFTWARE,
      technicalContact: TECHNICAL_CONTACT,
    })
    const result = await client.voidNumbers({
      cnpj: target.cnpj,
      series: body.series,
      firstNumber: body.firstNumber,
      lastNumber: body.lastNumber,
      reason,
    })
    if (result.status !== 'voided') {
      return {
        ok: false,
        error: 'rejected',
        code: result.code,
        message: result.message,
      }
    }
    const { data: claims } = await user.auth.getClaims()
    await rpc(service, 'nfce_finish_void', {
      p_org_id: body.orgId,
      p_unit_id: body.unitId,
      p_environment: target.environment,
      p_series: body.series,
      p_first_number: body.firstNumber,
      p_last_number: body.lastNumber,
      p_reason: reason,
      p_protocol: result.protocol,
      p_xml: result.xml,
      p_created_by: claims?.claims?.app_metadata?.oilio_uid ?? claims?.claims?.sub ?? null,
    })
    return { ok: true, protocol: result.protocol }
  } finally {
    session.close()
  }
}

async function connect(
  service: SupabaseClient,
  orgId: string,
  reservation: Reservation,
): Promise<{
  client: NfceClient
  offline: ((since: Date) => NfceClient) | null
  close: () => void
}> {
  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: orgId,
    p_unit_id: reservation.unit.id,
  })
  const session = await openSefaz(secrets, reservation.environment, () =>
    Promise.resolve((reservation.unit.fiscal.taxId ?? '').replace(/\D/g, '')),
  )
  const csc =
    reservation.settings.cscId && secrets.csc
      ? { id: reservation.settings.cscId, secret: secrets.csc }
      : undefined
  const options: NfceClientOptions = {
    state: reservation.unit.address.state.toUpperCase(),
    environment: reservation.environment,
    certificate: session.certificate,
    fetch: session.fetch,
    software: SOFTWARE,
    technicalContact: TECHNICAL_CONTACT,
    qrCodeVersion: QR_CODE_VERSION,
    csc,
  }
  const offline = csc
    ? (since: Date) =>
        new NfceClient({
          ...options,
          qrCodeVersion: 2,
          contingency: { type: 'offline', since, reason: CONTINGENCY_REASON },
        })
    : null
  return { client: new NfceClient(options), offline, close: session.close }
}

function storeOf(service: SupabaseClient): Store {
  return (name, args) => rpc(service, name, args)
}

async function openJob(
  service: SupabaseClient,
  job: RetryJob,
): Promise<{ client: NfceClient; close: () => void }> {
  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: job.orgId,
    p_unit_id: job.unitId,
  })
  const session = await openSefaz(secrets, job.environment, () => Promise.resolve(job.cnpj))
  const client = new NfceClient({
    state: job.state.toUpperCase(),
    environment: job.environment,
    certificate: session.certificate,
    fetch: session.fetch,
    software: SOFTWARE,
    technicalContact: TECHNICAL_CONTACT,
  })
  return { client, close: session.close }
}

async function retransmit(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<Body, { action: 'retransmit' }>,
): Promise<Outcome> {
  const job = await rpc<RetryJob>(user, 'nfce_begin_retransmit', {
    p_org_id: body.orgId,
    p_document_id: body.documentId,
  })
  const { client, close } = await openJob(service, job)
  try {
    return await transmit(storeOf(service), client, job, orgLogo(service))
  } finally {
    close()
  }
}

async function dispatch(
  service: SupabaseClient,
  token: string,
  request: Request,
): Promise<Response> {
  const expected = await rpc<string | null>(service, 'import_job_dispatch_token', {})
  if (!expected || !sameToken(token, expected)) {
    return respond({ ok: false, error: 'unauthorized' }, 401)
  }
  const body = (await request.json().catch(() => ({}))) as {
    action?: string
    orgId?: string
    unitId?: string
    gtins?: unknown
  }
  if (body.action === 'gtin-query') return respond(await gtinQuery(service, body))
  if (body.action === 'dfe-sync') {
    if (!body.orgId || !body.unitId) return respond({ ok: false, error: 'invalid_request' }, 400)
    try {
      return respond(
        await inboundSync(service, { action: 'dfe-sync', orgId: body.orgId, unitId: body.unitId }),
      )
    } catch (error) {
      console.error('dfe-sync failed', describeError(error))
      return respond({ ok: false, error: 'internal_error' }, 500)
    }
  }
  return respond(
    await runRetryQueue(storeOf(service), (job) => openJob(service, job), orgLogo(service)),
  )
}

function sameToken(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a)
  const right = new TextEncoder().encode(b)
  if (left.length !== right.length) return false
  return left.reduce((diff, byte, index) => diff | (byte ^ right[index]), 0) === 0
}

/**
 * Internal query of the SEFAZ GTIN registry (Cadastro Centralizado de GTIN,
 * NT 2022.001) with the org's own NFC-e certificate, for GTINs in the org's own
 * catalog. Reached only with the dispatch token; the certificate never leaves
 * the function and is loaded only once a slot is granted. Each call to SEFAZ
 * takes a slot from public.claim_fiscal_gtin_query, which holds the switch, the
 * interval between calls and the daily cap per org.
 */
async function gtinQuery(
  service: SupabaseClient,
  body: { orgId?: string; gtins?: unknown },
): Promise<Outcome> {
  const gtins = validGtins(body.gtins)
  const orgId = body.orgId
  if (!orgId || !gtins) return { ok: false, error: 'invalid_request' }
  const { data: settings } = await service
    .from('unit_nfce_settings')
    .select('unit_id, environment')
    .eq('org_id', orgId)
    .not('certificate_secret_id', 'is', null)
    .order('certificate_not_after', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!settings) return { ok: false, error: 'certificate_missing' }
  const claim = (gtin: string) =>
    rpc<GtinClaim>(service, 'claim_fiscal_gtin_query', { p_org_id: orgId, p_gtin: gtin })
  const sessions: SefazSession[] = []
  const fetch: Fetch = async (input, init) => {
    if (sessions.length === 0) {
      sessions.push(
        await openSefaz(
          await rpc<Secrets>(service, 'nfce_secrets', {
            p_org_id: orgId,
            p_unit_id: settings.unit_id,
          }),
          settings.environment,
          () => unitCnpj(service, orgId, settings.unit_id),
        ),
      )
    }
    return await sessions[0].fetch(input, init)
  }
  try {
    const results = await lookupGtins(fetch, gtins, claim)
    return {
      ok: true,
      results: results.map(({ gtin, cStat, xProd, ncm, cest, tpGTIN, error }) => ({
        gtin,
        cStat,
        xProd,
        ncm,
        cest,
        tpGTIN,
        ...(error ? { error } : {}),
      })),
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'unknown' }
  } finally {
    sessions.forEach((session) => session.close())
  }
}
