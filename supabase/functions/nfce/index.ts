import {
  attachProtocol,
  type Certificate,
  CertificateError,
  createDenoFetch,
  createFakeSefaz,
  createTestCertificate,
  type Fetch,
  isAuthorizedCode,
  loadCertificate,
  NfceClient,
  renderDanfe,
} from '@cbrl/dfe'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { InvoiceInputError, type Reservation, toConsumerInvoice } from './invoice.ts'

/**
 * NFC-e for the app's units. The app calls it with the signed-in user's JWT:
 * permission checks and number reservation run as that user (RPCs), and only
 * the secrets and the results go through the service role.
 *
 * Actions: `certificate` (store the unit's A1), `issue` (invoice a closed
 * order), `cancel` (cancel an authorized invoice) and `void` (inutilizar a
 * range of skipped numbers).
 */

const SOFTWARE = { name: 'Oilio', version: '1.0' }
const FAKE_SEFAZ = Deno.env.get('NFCE_SEFAZ_MODE') === 'fake'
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

type Outcome = Record<string, unknown> & { readonly ok: boolean }

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)
  const authorization = request.headers.get('Authorization')
  if (!authorization) return json({ ok: false, error: 'unauthorized' }, 401)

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
      case 'certificate':
        return json(await storeCertificate(user, service, body))
      case 'issue':
        return json(await issue(user, service, body))
      case 'cancel':
        return json(await cancel(user, service, body))
      case 'void':
        return json(await voidNumbers(user, service, body))
      default:
        return json({ ok: false, error: 'unknown_action' }, 400)
    }
  } catch (error) {
    if (error instanceof RpcError) return json({ ok: false, error: error.code }, 422)
    if (error instanceof InvoiceInputError || error instanceof CertificateError) {
      return json({ ok: false, error: error.message }, 422)
    }
    console.error('nfce failed', error instanceof Error ? error.name : 'unknown')
    return json({ ok: false, error: 'sefaz_unavailable' }, 502)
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
  if (now > certificate.notAfter) return { ok: false, error: 'certificate_expired' }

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
  return { ok: true, cnpj: certificate.cnpj, notAfter: certificate.notAfter.toISOString() }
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
  const { client, close } = await connect(service, body.orgId, reservation)
  try {
    if (reservation.pendingAccessKey) {
      const recovered = await recover(service, client, body.orgId, reservation)
      if (recovered) return recovered
    }

    const built = await buildInvoice(client, reservation)
    await rpc(service, 'nfce_record_attempt', {
      p_org_id: body.orgId,
      p_document_id: reservation.documentId,
      p_access_key: built.accessKey,
      p_xml: built.xml,
      p_total_cents: built.totalCents,
    })

    const result = await client.send(built)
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
    return { ok: false, error: 'pending_unresolved', code: status.code, message: status.message }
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
    p_danfe_html: renderDanfe(result.xml),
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
  }>(user, 'nfce_begin_cancel', { p_org_id: body.orgId, p_document_id: body.documentId })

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
    })
    const result = await client.cancel({
      accessKey: target.accessKey,
      protocol: target.protocol,
      reason: body.reason,
    })
    if (result.status !== 'cancelled') {
      return { ok: false, error: 'rejected', code: result.code, message: result.message }
    }
    await rpc(service, 'nfce_finish_cancel', {
      p_org_id: body.orgId,
      p_document_id: body.documentId,
      p_reason: body.reason.trim(),
      p_protocol: result.protocol,
      p_xml: result.xml,
    })
    return { ok: true, protocol: result.protocol }
  } finally {
    session.close()
  }
}

async function buildInvoice(client: NfceClient, reservation: Reservation) {
  const invoice = toConsumerInvoice(reservation, new Date())
  try {
    return await client.build(invoice)
  } catch (error) {
    if (error instanceof CertificateError) throw error
    throw new InvoiceInputError(error instanceof Error ? error.message : 'invalid_invoice')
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
  if (reason.length < 15 || reason.length > 255) return { ok: false, error: 'invalid_reason' }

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
    })
    const result = await client.voidNumbers({
      cnpj: target.cnpj,
      series: body.series,
      firstNumber: body.firstNumber,
      lastNumber: body.lastNumber,
      reason,
    })
    if (result.status !== 'voided') {
      return { ok: false, error: 'rejected', code: result.code, message: result.message }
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

interface Secrets {
  readonly certificate: string | null
  readonly password: string | null
  readonly csc: string | null
}

async function connect(
  service: SupabaseClient,
  orgId: string,
  reservation: Reservation,
): Promise<{ client: NfceClient; close: () => void }> {
  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: orgId,
    p_unit_id: reservation.unit.id,
  })
  const session = await openSefaz(secrets, reservation.environment, () =>
    Promise.resolve((reservation.unit.fiscal.taxId ?? '').replace(/\D/g, '')),
  )
  const client = new NfceClient({
    state: reservation.unit.address.state.toUpperCase(),
    environment: reservation.environment,
    certificate: session.certificate,
    fetch: session.fetch,
    software: SOFTWARE,
    qrCodeVersion: QR_CODE_VERSION,
    csc:
      reservation.settings.cscId && secrets.csc
        ? { id: reservation.settings.cscId, secret: secrets.csc }
        : undefined,
  })
  return { client, close: session.close }
}

interface SefazSession {
  readonly certificate: Certificate
  readonly fetch: Fetch
  readonly close: () => void
}

async function openSefaz(
  secrets: Secrets,
  environment: 'homologation' | 'production',
  cnpj: () => Promise<string>,
): Promise<SefazSession> {
  if (FAKE_SEFAZ) {
    if (environment === 'production') throw new CertificateError('fake_sefaz_in_production')
    return {
      certificate: await createTestCertificate({ cnpj: await cnpj() }),
      fetch: createFakeSefaz(),
      close: () => {},
    }
  }
  const certificate = await loadSecretsCertificate(secrets)
  const fetch = createDenoFetch(certificate)
  return { certificate, fetch, close: () => fetch.close() }
}

async function unitCnpj(service: SupabaseClient, orgId: string, unitId: string): Promise<string> {
  const { data } = await service
    .from('units')
    .select('fiscal')
    .eq('org_id', orgId)
    .eq('id', unitId)
    .single()
  return String(data?.fiscal?.taxId ?? '').replace(/\D/g, '')
}

async function loadSecretsCertificate(secrets: Secrets): Promise<Certificate> {
  if (!secrets.certificate || !secrets.password) {
    throw new CertificateError('certificate_missing')
  }
  return await readCertificate(secrets.certificate, secrets.password)
}

async function readCertificate(pfxBase64: string, password: string): Promise<Certificate> {
  try {
    return await loadCertificate(decodeBase64(pfxBase64), password)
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

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
}

function json(body: Outcome, status = 200): Response {
  return Response.json(body, { status })
}
