import {
  CertificateError,
  describeError,
  type InvoiceAuthorizationResult,
  isTransportFailure,
  NfeClient,
  renderDanfeA4,
} from '@cbrl/dfe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { type DestinationRate, loadDestinationRate } from './difal.ts'
import { InvoiceInputError } from './invoice.ts'
import { type NfeReservation, toInvoice } from './nfe_invoice.ts'
import { skippingBurnedNumbers } from './numbering.ts'
import {
  openSefaz,
  type Outcome,
  rpc,
  type Secrets,
  SOFTWARE,
  TECHNICAL_CONTACT,
  unitCnpj,
} from './session.ts'

/**
 * NF-e (model 55) actions: `nfe_issue` (sale or return of a closed order),
 * `nfe_correct` (CC-e), `nfe_cancel` and `nfe_void`. Same split as NFC-e:
 * checks and reservation as the user, secrets and results as the service.
 */

type Environment = 'homologation' | 'production'

export type NfeBody =
  | {
      readonly action: 'nfe_issue'
      readonly orgId: string
      readonly orderId: string
      readonly recipientId?: string | null
      readonly customerId?: string | null
      readonly returnsDocumentId?: string | null
      readonly returnItems?: readonly { readonly index: number; readonly quantity: number }[] | null
    }
  | {
      readonly action: 'nfe_correct'
      readonly orgId: string
      readonly documentId: string
      readonly correction: string
    }
  | {
      readonly action: 'nfe_cancel'
      readonly orgId: string
      readonly documentId: string
      readonly reason: string
    }
  | {
      readonly action: 'nfe_void'
      readonly orgId: string
      readonly unitId: string
      readonly series: number
      readonly firstNumber: number
      readonly lastNumber: number
      readonly reason: string
    }

interface EventTarget {
  readonly documentId: string
  readonly unitId: string
  readonly environment: Environment
  readonly accessKey: string
  readonly protocol: string
  readonly nextSequence: number
  readonly state: string
}

export async function nfeAction(
  user: SupabaseClient,
  service: SupabaseClient,
  body: NfeBody,
): Promise<Outcome> {
  switch (body.action) {
    case 'nfe_issue':
      return await skippingBurnedNumbers(
        () => issue(user, service, body),
        (documentId) =>
          rpc(service, 'nfe_burn_number', { p_org_id: body.orgId, p_document_id: documentId }),
      )
    case 'nfe_correct':
      return await correct(user, service, body)
    case 'nfe_cancel':
      return await cancel(user, service, body)
    case 'nfe_void':
      return await voidNumbers(user, service, body)
  }
}

async function issue(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<NfeBody, { action: 'nfe_issue' }>,
): Promise<Outcome> {
  const reservation = await rpc<NfeReservation>(user, 'nfe_reserve', {
    p_org_id: body.orgId,
    p_order_id: body.orderId,
    p_recipient_id: body.recipientId ?? null,
    p_returns_document_id: body.returnsDocumentId ?? null,
    p_return_items: body.returnItems ?? null,
    p_customer_id: body.customerId ?? null,
  })
  const client = await clientFor(service, body.orgId, reservation.unit.id, {
    state: reservation.unit.address.state.toUpperCase(),
    environment: reservation.environment,
    cnpj: (reservation.unit.fiscal.taxId ?? '').replace(/\D/g, ''),
    contingency: reservation.contingency,
  })
  try {
    const issuedAt = new Date()
    const destination = await loadDestinationRate(
      service,
      reservation.recipient.state.toUpperCase(),
      issuedAt,
    )
    const built = await build(client.nfe, reservation, issuedAt, destination)
    await rpc(service, 'nfe_record_attempt', {
      p_org_id: body.orgId,
      p_document_id: reservation.documentId,
      p_access_key: built.accessKey,
      p_xml: built.xml,
      p_total_cents: built.totalCents,
      p_emission_type: built.emissionType,
    })
    let result: InvoiceAuthorizationResult
    try {
      result = await client.nfe.send(built)
    } catch (error) {
      if (!reservation.contingency || !isTransportFailure(error)) throw error
      console.error('nfe contingency failed', describeError(error))
      return { ok: false, error: 'contingency_unavailable', documentId: reservation.documentId }
    }
    return await finish(service, body.orgId, reservation, result)
  } finally {
    client.close()
  }
}

async function build(
  client: NfeClient,
  reservation: NfeReservation,
  issuedAt: Date,
  destination: DestinationRate | null,
) {
  const invoice = toInvoice(reservation, issuedAt, destination)
  try {
    return await client.build(invoice)
  } catch (error) {
    if (error instanceof CertificateError) throw error
    throw new InvoiceInputError(error instanceof Error ? error.message : 'invalid_invoice')
  }
}

async function finish(
  service: SupabaseClient,
  orgId: string,
  reservation: Pick<NfeReservation, 'documentId' | 'number'>,
  result: InvoiceAuthorizationResult,
): Promise<Outcome> {
  const { documentId, number } = reservation
  const authorized = result.status === 'authorized'
  await rpc(service, 'nfe_finish', {
    p_org_id: orgId,
    p_document_id: documentId,
    p_status: result.status,
    p_code: result.code,
    p_message: result.message,
    p_protocol: authorized ? result.protocol : null,
    p_authorized_at: authorized ? result.authorizedAt : null,
    p_xml: authorized ? result.xml : result.sentXml,
    p_danfe_html: authorized ? renderDanfeA4(result.xml) : null,
  })
  if (authorized) return { ok: true, documentId, protocol: result.protocol }
  return {
    ok: false,
    error: result.status,
    code: result.code,
    message: result.message,
    documentId,
    number,
  }
}

async function correct(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<NfeBody, { action: 'nfe_correct' }>,
): Promise<Outcome> {
  const correction = body.correction.trim()
  if (correction.length < 15 || correction.length > 1000) {
    return { ok: false, error: 'invalid_correction' }
  }
  const target = await beginEvent(user, body.orgId, body.documentId)
  if (target.nextSequence > 20) return { ok: false, error: 'too_many_corrections' }
  const client = await clientFor(service, body.orgId, target.unitId, {
    state: target.state.toUpperCase(),
    environment: target.environment,
    cnpj: await unitCnpj(service, body.orgId, target.unitId),
    contingency: null,
  })
  try {
    const result = await client.nfe.correct({
      accessKey: target.accessKey,
      sequence: target.nextSequence,
      correction,
    })
    if (result.status !== 'registered') {
      return { ok: false, error: 'rejected', code: result.code, message: result.message }
    }
    await rpc(service, 'nfe_finish_correction', {
      p_org_id: body.orgId,
      p_document_id: body.documentId,
      p_sequence: target.nextSequence,
      p_correction: correction,
      p_protocol: result.protocol,
      p_xml: result.xml,
      p_created_by: await actor(user),
    })
    return { ok: true, protocol: result.protocol, sequence: target.nextSequence }
  } finally {
    client.close()
  }
}

async function cancel(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<NfeBody, { action: 'nfe_cancel' }>,
): Promise<Outcome> {
  const reason = body.reason.trim()
  if (reason.length < 15 || reason.length > 255) return { ok: false, error: 'invalid_reason' }
  const target = await beginEvent(user, body.orgId, body.documentId)
  const client = await clientFor(service, body.orgId, target.unitId, {
    state: target.state.toUpperCase(),
    environment: target.environment,
    cnpj: await unitCnpj(service, body.orgId, target.unitId),
    contingency: null,
  })
  try {
    const result = await client.nfe.cancel({
      accessKey: target.accessKey,
      protocol: target.protocol,
      reason,
    })
    if (result.status !== 'cancelled') {
      return { ok: false, error: 'rejected', code: result.code, message: result.message }
    }
    await rpc(service, 'nfe_finish_cancel', {
      p_org_id: body.orgId,
      p_document_id: body.documentId,
      p_reason: reason,
      p_protocol: result.protocol,
      p_xml: result.xml,
    })
    return { ok: true, protocol: result.protocol }
  } finally {
    client.close()
  }
}

async function voidNumbers(
  user: SupabaseClient,
  service: SupabaseClient,
  body: Extract<NfeBody, { action: 'nfe_void' }>,
): Promise<Outcome> {
  const reason = body.reason.trim()
  if (reason.length < 15 || reason.length > 255) return { ok: false, error: 'invalid_reason' }
  const target = await rpc<{ environment: Environment; state: string; cnpj: string }>(
    user,
    'nfe_begin_void',
    {
      p_org_id: body.orgId,
      p_unit_id: body.unitId,
      p_series: body.series,
      p_first_number: body.firstNumber,
      p_last_number: body.lastNumber,
    },
  )
  const client = await clientFor(service, body.orgId, body.unitId, {
    state: target.state.toUpperCase(),
    environment: target.environment,
    cnpj: target.cnpj,
    contingency: null,
  })
  try {
    const result = await client.nfe.voidNumbers({
      cnpj: target.cnpj,
      series: body.series,
      firstNumber: body.firstNumber,
      lastNumber: body.lastNumber,
      reason,
    })
    if (result.status !== 'voided') {
      return { ok: false, error: 'rejected', code: result.code, message: result.message }
    }
    await rpc(service, 'nfe_finish_void', {
      p_org_id: body.orgId,
      p_unit_id: body.unitId,
      p_environment: target.environment,
      p_series: body.series,
      p_first_number: body.firstNumber,
      p_last_number: body.lastNumber,
      p_reason: reason,
      p_protocol: result.protocol,
      p_xml: result.xml,
      p_created_by: await actor(user),
    })
    return { ok: true, protocol: result.protocol }
  } finally {
    client.close()
  }
}

async function beginEvent(
  user: SupabaseClient,
  orgId: string,
  documentId: string,
): Promise<EventTarget> {
  return await rpc<EventTarget>(user, 'nfe_begin_event', {
    p_org_id: orgId,
    p_document_id: documentId,
  })
}

async function clientFor(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
  target: {
    state: string
    environment: Environment
    cnpj: string
    contingency: NfeReservation['contingency']
  },
): Promise<{ nfe: NfeClient; close: () => void }> {
  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: orgId,
    p_unit_id: unitId,
  })
  const session = await openSefaz(secrets, target.environment, () => Promise.resolve(target.cnpj))
  const nfe = new NfeClient({
    state: target.state,
    environment: target.environment,
    certificate: session.certificate,
    fetch: session.fetch,
    software: SOFTWARE,
    technicalContact: TECHNICAL_CONTACT,
    contingency: target.contingency
      ? {
          type: target.contingency.type,
          since: new Date(target.contingency.since),
          reason: target.contingency.reason,
        }
      : undefined,
  })
  return { nfe, close: session.close }
}

async function actor(user: SupabaseClient): Promise<string | null> {
  const { data } = await user.auth.getClaims()
  return data?.claims?.app_metadata?.oilio_uid ?? data?.claims?.sub ?? null
}
