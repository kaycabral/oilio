'use server'

import { parseDifalRateForm } from '@/features/fiscal/core/difal-form'
import { parseVoidNumbersForm, skippedNumbersNotice } from '@/features/fiscal/core/nfce-form'
import {
  nfeErrorMessage,
  parseFiscalRecipientForm,
  parseNfeCancelForm,
  parseNfeContingencyForm,
  parseNfeCorrectionForm,
  parseNfeIssueForm,
  parseNfeSettingsForm,
} from '@/features/fiscal/core/nfe-form'
import { parseNfeReturnForm } from '@/features/fiscal/core/nfe-return'
import { sessionDb } from '@/shared/db/client'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'

export type NfeActionResult =
  { ok: true; message?: string; id?: string } | { ok: false; error: string }

type FunctionOutcome = {
  ok: boolean
  error?: string
  message?: string | null
  skippedNumbers?: number[]
}

function isOutcome(value: unknown): value is FunctionOutcome {
  return typeof value === 'object' && value !== null && 'ok' in value
}

async function outcomeOf(response: unknown): Promise<FunctionOutcome | null> {
  if (!(response instanceof Response)) return null
  const body: unknown = await response.json().catch(() => null)
  return isOutcome(body) ? body : null
}

async function invokeNfe(body: Record<string, unknown>): Promise<FunctionOutcome> {
  const db = await sessionDb()
  const result = await db.functions.invoke<unknown>('nfce', { body })
  if (isOutcome(result.data)) return result.data
  const context: unknown = result.error === null ? null : Reflect.get(result.error, 'context')
  return (await outcomeOf(context)) ?? { ok: false, error: 'service_unavailable' }
}

function failure(outcome: FunctionOutcome): NfeActionResult {
  const error = nfeErrorMessage(outcome.error ?? '', outcome.message)
  const skipped = skippedNumbersNotice(outcome.skippedNumbers)
  return { ok: false, error: skipped ? `${error} ${skipped}` : error }
}

function issued(outcome: FunctionOutcome, message: string): NfeActionResult {
  if (!outcome.ok) return failure(outcome)
  const skipped = skippedNumbersNotice(outcome.skippedNumbers)
  return { ok: true, message: skipped ? `${message}. ${skipped}` : message }
}

function rpcFailure(message: string): NfeActionResult {
  return { ok: false, error: nfeErrorMessage(message.split(/\s/)[0] ?? '') }
}

export async function saveNfeSettings(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseNfeSettingsForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const db = await sessionDb()
  const { error } = await db.rpc('save_unit_nfe_settings', {
    p_org_id: r.ctx.membership.orgId,
    p_unit_id: parsed.unitId,
    p_enabled: parsed.enabled,
    p_series: parsed.series,
    p_next_number: parsed.nextNumber,
  })
  if (error) return rpcFailure(error.message)
  revalidatePath(`/units/${parsed.unitId}`)
  return { ok: true, message: 'Configuração da NF-e salva' }
}

export async function setNfeContingency(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseNfeContingencyForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const db = await sessionDb()
  const { error } = await db.rpc('set_nfe_contingency', {
    p_org_id: r.ctx.membership.orgId,
    p_unit_id: parsed.unitId,
    p_type: parsed.type ?? '',
    p_reason: parsed.reason ?? '',
  })
  if (error) return rpcFailure(error.message)
  revalidatePath(`/units/${parsed.unitId}`)
  return {
    ok: true,
    message: parsed.type ? 'Contingência SVC ativada' : 'Contingência desligada',
  }
}

export async function voidNfeNumbers(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseVoidNumbersForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const outcome = await invokeNfe({
    action: 'nfe_void',
    orgId: r.ctx.membership.orgId,
    ...parsed,
  })
  revalidatePath(`/units/${parsed.unitId}`)
  return outcome.ok ? { ok: true, message: 'Numeração da NF-e inutilizada' } : failure(outcome)
}

export async function saveFiscalRecipient(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const parsed = parseFiscalRecipientForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const db = await sessionDb()
  const { data, error } = await db.rpc('save_fiscal_recipient', {
    p_org_id: r.ctx.membership.orgId,
    p_id: parsed.id ?? '',
    p_tax_id: parsed.taxId,
    p_name: parsed.name,
    p_state_registration: parsed.stateRegistration ?? '',
    p_ie_indicator: parsed.ieIndicator,
    p_email: parsed.email ?? '',
    p_street: parsed.street,
    p_number: parsed.number,
    p_complement: parsed.complement ?? '',
    p_district: parsed.district,
    p_city_ibge_code: parsed.cityIbgeCode,
    p_city_name: parsed.cityName,
    p_state: parsed.state,
    p_postal_code: parsed.postalCode,
  })
  if (error) {
    if (error.code === '23505')
      return { ok: false, error: 'Já existe destinatário com esse CPF/CNPJ' }
    return rpcFailure(error.message)
  }
  const orderId = formString(formData, 'orderId').trim()
  if (orderId) revalidatePath(`/orders/${orderId}`)
  revalidatePath('/fiscal')
  return { ok: true, message: 'Destinatário salvo', id: data }
}

export async function issueNfe(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const parsed = parseNfeIssueForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const outcome = await invokeNfe({
    action: 'nfe_issue',
    orgId: r.ctx.membership.orgId,
    orderId: parsed.orderId,
    recipientId: parsed.recipientId,
    difal: parsed.difal,
  })
  revalidatePath(`/orders/${parsed.orderId}`)
  return issued(outcome, 'NF-e autorizada')
}

export async function returnNfe(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const parsed = parseNfeReturnForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const outcome = await invokeNfe({
    action: 'nfe_issue',
    orgId: r.ctx.membership.orgId,
    orderId: parsed.orderId,
    returnsDocumentId: parsed.documentId,
    returnItems: parsed.items,
  })
  revalidatePath(`/orders/${parsed.orderId}`)
  return issued(outcome, 'NF-e de devolução autorizada')
}

export async function correctNfe(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const parsed = parseNfeCorrectionForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const outcome = await invokeNfe({
    action: 'nfe_correct',
    orgId: r.ctx.membership.orgId,
    documentId: parsed.documentId,
    correction: parsed.text,
  })
  revalidatePath(`/orders/${parsed.orderId}`)
  return outcome.ok ? { ok: true, message: 'Carta de correção registrada' } : failure(outcome)
}

export async function cancelNfe(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const parsed = parseNfeCancelForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const outcome = await invokeNfe({
    action: 'nfe_cancel',
    orgId: r.ctx.membership.orgId,
    documentId: parsed.documentId,
    reason: parsed.text,
  })
  revalidatePath(`/orders/${parsed.orderId}`)
  return outcome.ok ? { ok: true, message: 'NF-e cancelada' } : failure(outcome)
}

export async function anonymizeFiscalRecipient(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const id = formString(formData, 'id').trim()
  if (!id) return { ok: false, error: 'Destinatário não informado' }

  const db = await sessionDb()
  const { error } = await db.rpc('anonymize_fiscal_recipient', {
    p_org_id: r.ctx.membership.orgId,
    p_id: id,
  })
  if (error) return rpcFailure(error.message)
  revalidatePath('/fiscal')
  return { ok: true, message: 'Dados do destinatário apagados' }
}

export async function saveDifalRate(formData: FormData): Promise<NfeActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseDifalRateForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const db = await sessionDb()
  const orgId = r.ctx.membership.orgId
  const { error } =
    parsed.internalRate === null
      ? await db.rpc('reset_org_difal_rate', { p_org_id: orgId, p_state: parsed.state })
      : await db.rpc('save_org_difal_rate', {
          p_org_id: orgId,
          p_state: parsed.state,
          p_internal_rate: parsed.internalRate,
          p_fcp_rate: parsed.fcpRate,
        })
  if (error) return rpcFailure(error.message)
  revalidatePath('/fiscal')
  return {
    ok: true,
    message: parsed.internalRate === null ? 'Alíquota padrão restaurada' : 'Alíquota salva',
  }
}
