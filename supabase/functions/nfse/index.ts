import {
  type Certificate,
  CertificateError,
  createTestCertificate,
  describeError,
  dpsId,
  type Fetch,
  isTransportFailure,
  loadCertificate,
  NfseClient,
  type NfseIssueResult,
} from '@cbrl/dfe'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createFiscalFetch, relayConfig } from '../_shared/fiscal_fetch.ts'
import { deployedEnvironment, environmentAllowed } from './environment.ts'
import { createFakeSefin } from './fake.ts'
import { type IssRateLookup, localDate, lookupIssRate } from './iss_rate.ts'
import { type Outcome, respond } from './response.ts'
import {
  NFSE_ENVIRONMENTS,
  type Reservation,
  ServiceInputError,
  toServiceInvoice,
  utcOffsetMinutes,
} from './service.ts'

/**
 * NFS-e (Padrão Nacional) for the app's units. The app calls it with the
 * signed-in user's JWT: permission checks and number reservation run as that
 * user (RPCs), and only the secrets and the results go through the service
 * role. The A1 certificate is the one stored for NFC-e.
 *
 * Actions: `issue` (invoice a closed order's services), `replace` (issue a
 * substitute for an issued NFS-e), `cancel` (cancel an issued NFS-e) and
 * `iss_rate` (the municipality's ISS rate for a cTribNac, read from the ADN
 * with the unit's certificate, to suggest in the settings).
 */

const SOFTWARE = { name: 'Oilio', version: '1.0' }
const FAKE_SEFIN = Deno.env.get('NFSE_SEFIN_MODE') === 'fake'
const DEPLOYED_ENVIRONMENT = deployedEnvironment(Deno.env.get('FISCAL_ENVIRONMENT'))
const RELAY = relayConfig((name) => Deno.env.get(name))
const CANCEL_REASONS = new Set([1, 2, 9])

type Body =
  | {
      readonly action: 'issue'
      readonly orgId: string
      readonly orderId: string
      readonly customerTaxId?: string | null
      readonly customerName?: string | null
    }
  | {
      readonly action: 'replace'
      readonly orgId: string
      readonly orderId: string
      readonly documentId: string
      readonly description: string
      readonly customerTaxId?: string | null
      readonly customerName?: string | null
    }
  | {
      readonly action: 'cancel'
      readonly orgId: string
      readonly documentId: string
      readonly reason: number
      readonly description: string
    }
  | {
      readonly action: 'iss_rate'
      readonly orgId: string
      readonly unitId: string
      readonly cityIbgeCode: string
      readonly nationalCode: string
    }

Deno.serve(async (request) => {
  if (request.method !== 'POST') return respond({ ok: false, error: 'method_not_allowed' }, 405)
  const authorization = request.headers.get('Authorization')
  if (!authorization) return respond({ ok: false, error: 'unauthorized' }, 401)

  const url = Deno.env.get('SUPABASE_URL')!
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  try {
    const body = (await request.json()) as Body
    switch (body.action) {
      case 'issue':
        return respond(await issue(user, service, body, null))
      case 'replace':
        return respond(await issue(user, service, body, body))
      case 'cancel':
        return respond(await cancel(user, service, body))
      case 'iss_rate':
        return respond(await issRate(user, service, body))
      default:
        return respond({ ok: false, error: 'unknown_action' }, 400)
    }
  } catch (error) {
    if (error instanceof RpcError) return respond({ ok: false, error: error.code }, 422)
    if (error instanceof ServiceInputError || error instanceof CertificateError) {
      return respond({ ok: false, error: error.message }, 422)
    }
    if (isTransportFailure(error)) {
      console.error('nfse failed', describeError(error))
      return respond({ ok: false, error: 'sefin_unavailable' }, 502)
    }
    if (error instanceof Error && !(error instanceof TypeError)) {
      return respond({ ok: false, error: 'invalid_dps', message: error.message }, 422)
    }
    console.error('nfse failed', describeError(error))
    return respond({ ok: false, error: 'internal_error' }, 500)
  }
})

async function issue(
  user: SupabaseClient,
  service: SupabaseClient,
  body: {
    readonly orgId: string
    readonly orderId: string
    readonly customerTaxId?: string | null
    readonly customerName?: string | null
  },
  replacement: { readonly documentId: string; readonly description: string } | null,
): Promise<Outcome> {
  const description = replacement?.description.trim()
  if (description !== undefined && (description.length < 15 || description.length > 255)) {
    return { ok: false, error: 'invalid_reason' }
  }
  const reservation = await rpc<Reservation>(user, 'nfse_reserve', {
    p_org_id: body.orgId,
    p_order_id: body.orderId,
    p_customer_tax_id: body.customerTaxId ?? null,
    p_replaces_document_id: replacement?.documentId ?? null,
    p_customer_name: body.customerName ?? null,
  })
  const now = new Date()
  const session = await openSefin(service, body.orgId, reservation.unit.id, reservation, now)
  try {
    if (reservation.pendingDpsId) {
      const recovered = await recover(service, session.client, body.orgId, reservation)
      if (recovered) return recovered
    }
    const invoice = toServiceInvoice(reservation, now, SOFTWARE)
    const replaces = reservation.replaces
      ? { accessKey: reservation.replaces.accessKey, reason: '99' as const, description }
      : undefined
    await rpc(service, 'nfse_record_attempt', {
      p_org_id: body.orgId,
      p_document_id: reservation.documentId,
      p_dps_id: dpsId(invoice),
      p_xml: null,
      p_amount_cents: invoice.amountCents,
    })
    const result = await session.client.issue({ ...invoice, replaces })
    return await finish(service, body.orgId, reservation.documentId, result)
  } finally {
    session.close()
  }
}

async function finish(
  service: SupabaseClient,
  orgId: string,
  documentId: string,
  result: NfseIssueResult,
): Promise<Outcome> {
  if (result.status === 'issued') {
    await rpc(service, 'nfse_finish', {
      p_org_id: orgId,
      p_document_id: documentId,
      p_status: 'issued',
      p_message: result.alerts.map((alert) => alert.description).join('; ') || null,
      p_access_key: result.accessKey,
      p_xml: result.xml,
      p_danfse_url: result.danfseUrl,
    })
    return { ok: true, documentId, accessKey: result.accessKey }
  }
  const message = result.errors.map((error) => `${error.code} ${error.description}`).join('; ')
  await rpc(service, 'nfse_finish', {
    p_org_id: orgId,
    p_document_id: documentId,
    p_status: 'rejected',
    p_message: message,
    p_access_key: null,
    p_xml: result.sentXml,
    p_danfse_url: null,
  })
  return { ok: false, error: 'rejected', message, documentId }
}

/**
 * A pending attempt whose answer was lost: the Sefin may have issued it. When
 * its DPS already has an NFS-e, that one is stored; otherwise the caller
 * sends a fresh DPS with the same number.
 */
async function recover(
  service: SupabaseClient,
  client: NfseClient,
  orgId: string,
  reservation: Reservation,
): Promise<Outcome | null> {
  const accessKey = await client.accessKeyOf(reservation.pendingDpsId!)
  if (!accessKey) return null
  const xml = await client.query(accessKey)
  if (!xml) return null
  return await finish(service, orgId, reservation.documentId, {
    status: 'issued',
    accessKey,
    dpsId: reservation.pendingDpsId!,
    xml,
    danfseUrl: '',
    alerts: [],
  })
}

async function cancel(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<Body, { action: 'cancel' }>,
): Promise<Outcome> {
  const description = body.description.trim()
  if (!CANCEL_REASONS.has(body.reason) || description.length < 15 || description.length > 255) {
    return { ok: false, error: 'invalid_reason' }
  }
  const target = await rpc<{
    documentId: string
    unitId: string
    environment: Reservation['environment']
    accessKey: string
    taxId: string
    timezone: string
  }>(user, 'nfse_begin_cancel', { p_org_id: body.orgId, p_document_id: body.documentId })

  const now = new Date()
  const session = await openSefin(
    service,
    body.orgId,
    target.unitId,
    {
      environment: target.environment,
      unit: { timezone: target.timezone, fiscal: { taxId: target.taxId } },
    },
    now,
  )
  try {
    const result = await session.client.cancel({
      accessKey: target.accessKey,
      authorTaxId: target.taxId,
      reason: body.reason as 1 | 2 | 9,
      description,
    })
    if (result.status !== 'registered') {
      const message = result.errors.map((error) => `${error.code} ${error.description}`).join('; ')
      return { ok: false, error: 'rejected', message }
    }
    await rpc(service, 'nfse_finish_cancel', {
      p_org_id: body.orgId,
      p_document_id: body.documentId,
      p_reason: description,
      p_xml: result.xml,
    })
    return { ok: true }
  } finally {
    session.close()
  }
}

async function issRate(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<Body, { action: 'iss_rate' }>,
): Promise<Outcome> {
  const cached = await rpc<IssRateLookup | null>(user, 'nfse_iss_lookup_begin', {
    p_org_id: body.orgId,
    p_unit_id: body.unitId,
    p_city_ibge_code: body.cityIbgeCode,
    p_national_code: body.nationalCode,
  })
  if (cached) return { ok: true, lookup: cached }
  if (FAKE_SEFIN) return { ok: true, lookup: { status: 'unavailable' } }
  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: body.orgId,
    p_unit_id: body.unitId,
  })
  if (!secrets?.certificate || !secrets.password) return { ok: false, error: 'certificate_missing' }
  const certificate = await readCertificate(secrets.certificate, secrets.password)
  const fetch = createFiscalFetch(certificate, RELAY)
  let lookup: IssRateLookup
  try {
    lookup = await lookupIssRate({
      fetch,
      environment: NFSE_ENVIRONMENTS[DEPLOYED_ENVIRONMENT],
      cityIbgeCode: body.cityIbgeCode,
      nationalCode: body.nationalCode,
      date: localDate(new Date(), 'America/Sao_Paulo'),
    })
  } finally {
    fetch.close()
  }
  await rpc(service, 'nfse_iss_lookup_store', {
    p_city_ibge_code: body.cityIbgeCode,
    p_national_code: body.nationalCode,
    p_result: lookup,
  })
  return { ok: true, lookup }
}

interface Secrets {
  readonly certificate: string | null
  readonly password: string | null
}

interface SefinSession {
  readonly client: NfseClient
  readonly close: () => void
}

async function openSefin(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
  target: {
    readonly environment: Reservation['environment']
    readonly unit: { readonly timezone: string; readonly fiscal: { readonly taxId?: string } }
  },
  now: Date,
): Promise<SefinSession> {
  const { certificate, fetch, close } = await connection(service, orgId, unitId, target)
  const client = new NfseClient({
    environment: NFSE_ENVIRONMENTS[target.environment],
    certificate,
    fetch,
    utcOffsetMinutes: utcOffsetMinutes(target.unit.timezone, now),
    software: SOFTWARE,
  })
  return { client, close }
}

async function connection(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
  target: {
    readonly environment: Reservation['environment']
    readonly unit: { readonly fiscal: { readonly taxId?: string } }
  },
): Promise<{ certificate: Certificate; fetch: Fetch; close: () => void }> {
  if (!environmentAllowed(target.environment, DEPLOYED_ENVIRONMENT)) {
    throw new CertificateError('fiscal_environment_mismatch')
  }
  if (FAKE_SEFIN) {
    if (target.environment === 'production') throw new CertificateError('fake_sefin_in_production')
    const cnpj = (target.unit.fiscal.taxId ?? '').replace(/\D/g, '')
    return {
      certificate: await createTestCertificate({ cnpj }),
      fetch: createFakeSefin(),
      close: () => {},
    }
  }
  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: orgId,
    p_unit_id: unitId,
  })
  if (!secrets?.certificate || !secrets.password) throw new CertificateError('certificate_missing')
  const certificate = await readCertificate(secrets.certificate, secrets.password)
  const fetch = createFiscalFetch(certificate, RELAY)
  return { certificate, fetch, close: () => fetch.close() }
}

async function readCertificate(pfxBase64: string, password: string): Promise<Certificate> {
  try {
    const bytes = Uint8Array.from(atob(pfxBase64), (char) => char.charCodeAt(0))
    return await loadCertificate(bytes, password)
  } catch {
    throw new CertificateError('certificate_invalid')
  }
}

class RpcError extends Error {
  override name = 'RpcError'
  constructor(readonly code: string) {
    super(code)
  }
}

async function rpc<T = unknown>(
  client: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(name, args)
  if (error) throw new RpcError(error.message)
  return data as T
}
