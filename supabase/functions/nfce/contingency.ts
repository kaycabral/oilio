import {
  attachProtocol,
  CertificateError,
  isAuthorizedCode,
  isTransportFailure,
  type NfceClient,
  renderDanfe,
  SefazHttpError,
} from '@cbrl/dfe'
import { danfeOptions, type LogoSource, noLogo } from './brand.ts'
import { InvoiceInputError, type Reservation, toConsumerInvoice } from './invoice.ts'
import { type Outcome, RpcError } from './session.ts'

/**
 * Offline contingency (tpEmis 9) and the retry queue. When SEFAZ does not
 * answer and the unit allows it, the sale gets a contingency NFC-e: its DANFCE
 * is valid at once and the invoice is transmitted later, by the queue or by
 * the cashier. Before transmitting, the attempt sent before the outage is
 * queried: when SEFAZ authorized it after all, the document goes back to it.
 */

export type Store = (name: string, args: Record<string, unknown>) => Promise<unknown>

export interface RetryJob {
  readonly orgId: string
  readonly documentId: string
  readonly unitId: string
  readonly status: 'pending' | 'contingency'
  readonly environment: 'homologation' | 'production'
  readonly accessKey: string
  readonly originalAccessKey: string | null
  readonly originalXml: string | null
  readonly totalCents: number | null
  readonly xml: string
  readonly state: string
  readonly cnpj: string
}

export const CONTINGENCY_REASON = 'SEFAZ sem resposta no momento da venda'
const PARALYZED = new Set([108, 109])

/** Whether a failure means SEFAZ is out of reach, as opposed to a bad invoice or certificate. */
export function isSefazUnavailable(error: unknown): boolean {
  if (
    error instanceof CertificateError ||
    error instanceof InvoiceInputError ||
    error instanceof RpcError
  ) {
    return false
  }
  if (error instanceof SefazHttpError) return error.status >= 500
  return isTransportFailure(error)
}

/** `cStat` 108/109: the authorizer is paralyzed. */
export function isParalyzed(code: number): boolean {
  return PARALYZED.has(code)
}

export async function buildInvoice(client: NfceClient, reservation: Reservation, issuedAt: Date) {
  const invoice = toConsumerInvoice(reservation, issuedAt)
  try {
    return await client.build(invoice)
  } catch (error) {
    if (error instanceof CertificateError) throw error
    throw new InvoiceInputError(error instanceof Error ? error.message : 'invalid_invoice')
  }
}

export async function issueOffline(
  store: Store,
  client: NfceClient,
  orgId: string,
  reservation: Reservation,
  since: Date,
  logo: LogoSource = noLogo,
): Promise<Outcome> {
  const built = await buildInvoice(client, reservation, since)
  await store('nfce_enter_contingency', {
    p_org_id: orgId,
    p_document_id: reservation.documentId,
    p_access_key: built.accessKey,
    p_xml: built.xml,
    p_total_cents: built.totalCents,
    p_since: since.toISOString(),
    p_danfe_html: renderDanfe(built.xml, danfeOptions(await logo(orgId), reservation.documentId)),
  })
  return { ok: true, documentId: reservation.documentId, contingency: true }
}

export async function transmit(
  store: Store,
  client: NfceClient,
  job: RetryJob,
  logo: LogoSource = noLogo,
): Promise<Outcome> {
  if (job.status === 'pending') {
    return await recoverPending(store, client, job, logo)
  }
  const restored = await restoreOriginal(store, client, job, logo)
  if (restored) return restored

  const result = await client.send({
    accessKey: job.accessKey,
    xml: job.xml,
    totalCents: job.totalCents ?? 0,
    issuedAt: '',
    emissionType: 9,
    qrCodeUrl: '',
    lookupUrl: '',
  })
  if (result.status === 'authorized') {
    return await authorize(
      store,
      job.orgId,
      job.documentId,
      {
        code: result.code,
        message: result.message,
        protocol: result.protocol,
        authorizedAt: result.authorizedAt,
        xml: result.xml,
      },
      logo,
    )
  }
  if (isParalyzed(result.code)) {
    return {
      ok: false,
      error: 'sefaz_unavailable',
      code: result.code,
      message: result.message,
    }
  }
  await store('nfce_finish', {
    p_org_id: job.orgId,
    p_document_id: job.documentId,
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
  }
}

async function restoreOriginal(
  store: Store,
  client: NfceClient,
  job: RetryJob,
  logo: LogoSource,
): Promise<Outcome | null> {
  if (!job.originalAccessKey || !job.originalXml) return null
  const original = await client.query(job.originalAccessKey)
  if (!isAuthorizedCode(original.code) || !original.protocolXml) return null
  await store('nfce_restore_original', {
    p_org_id: job.orgId,
    p_document_id: job.documentId,
  })
  return await authorize(
    store,
    job.orgId,
    job.documentId,
    {
      code: original.code,
      message: original.message,
      protocol: original.protocol ?? '',
      authorizedAt: original.authorizedAt ?? new Date().toISOString(),
      xml: attachProtocol(job.originalXml, original.protocolXml),
    },
    logo,
  )
}

async function recoverPending(
  store: Store,
  client: NfceClient,
  job: RetryJob,
  logo: LogoSource,
): Promise<Outcome> {
  const status = await client.query(job.accessKey)
  if (!isAuthorizedCode(status.code) || !status.protocolXml) {
    return {
      ok: false,
      error: 'pending_unresolved',
      code: status.code,
      message: status.message,
    }
  }
  return await authorize(
    store,
    job.orgId,
    job.documentId,
    {
      code: status.code,
      message: status.message,
      protocol: status.protocol ?? '',
      authorizedAt: status.authorizedAt ?? new Date().toISOString(),
      xml: attachProtocol(job.xml, status.protocolXml),
    },
    logo,
  )
}

export async function authorize(
  store: Store,
  orgId: string,
  documentId: string,
  result: {
    code: number
    message: string
    protocol: string
    authorizedAt: string
    xml: string
  },
  logo: LogoSource = noLogo,
): Promise<Outcome> {
  await store('nfce_finish', {
    p_org_id: orgId,
    p_document_id: documentId,
    p_status: 'authorized',
    p_code: result.code,
    p_message: result.message,
    p_protocol: result.protocol,
    p_authorized_at: result.authorizedAt,
    p_xml: result.xml,
    p_danfe_html: renderDanfe(result.xml, danfeOptions(await logo(orgId), documentId)),
  })
  return { ok: true, documentId, protocol: result.protocol }
}

/** Drains due documents; each failure is logged and retried later with backoff. */
export async function runRetryQueue(
  store: Store,
  open: (job: RetryJob) => Promise<{ client: NfceClient; close: () => void }>,
  logo: LogoSource = noLogo,
): Promise<Outcome> {
  const jobs = ((await store('nfce_retry_take', { p_limit: 20 })) ?? []) as RetryJob[]
  let authorized = 0
  for (const job of jobs) {
    try {
      const { client, close } = await open(job)
      try {
        if ((await transmit(store, client, job, logo)).ok) authorized += 1
      } finally {
        close()
      }
    } catch (error) {
      console.error('nfce retry failed', error instanceof Error ? error.name : 'unknown')
    }
  }
  return { ok: true, taken: jobs.length, authorized }
}
