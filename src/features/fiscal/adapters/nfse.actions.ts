'use server'

import { invokeFiscalFunction } from '@/features/fiscal/adapters/invoke-fiscal-function'
import {
  nfseErrorMessage,
  parseNfseCancelForm,
  parseNfseCustomer,
  parseNfseReplaceForm,
  parseNfseSettingsForm,
} from '@/features/fiscal/core/nfse-form'
import { sessionDb } from '@/shared/db/client'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'

export type NfseActionResult = { ok: true; message?: string } | { ok: false; error: string }

type FunctionOutcome = { ok: boolean; error?: string; message?: string | null }

function invokeNfse(body: Record<string, unknown>): Promise<FunctionOutcome> {
  return invokeFiscalFunction('nfse', body)
}

function failure(outcome: FunctionOutcome): NfseActionResult {
  return { ok: false, error: nfseErrorMessage(outcome.error ?? '', outcome.message) }
}

export async function saveNfseSettings(formData: FormData): Promise<NfseActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseNfseSettingsForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const db = await sessionDb()
  const { error } = await db.rpc('save_unit_nfse_settings', {
    p_org_id: r.ctx.membership.orgId,
    p_unit_id: parsed.unitId,
    p_enabled: parsed.enabled,
    p_municipal_registration: parsed.municipalRegistration ?? '',
    p_city_ibge_code: parsed.cityIbgeCode,
    p_series: parsed.series,
    p_next_number: parsed.nextNumber,
    p_default_national_code: parsed.defaultNationalCode ?? '',
    p_default_nbs: parsed.defaultNbs ?? '',
    p_iss_rate: parsed.issRate,
    p_simples_tax_rate: parsed.simplesTaxRate ?? undefined,
    p_special_regime: parsed.specialRegime,
    p_ibs_cbs: parsed.ibsCbs,
    p_operation_code: parsed.operationCode,
    p_default_ibs_cbs_cst: parsed.defaultIbsCbsCst,
    p_default_ibs_cbs_classification: parsed.defaultIbsCbsClassification,
  })
  if (error) return { ok: false, error: nfseErrorMessage(error.message.split(/\s/)[0] ?? '') }
  return { ok: true, message: 'Configuração da NFS-e salva' }
}

export async function issueNfse(formData: FormData): Promise<NfseActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const orderId = formString(formData, 'orderId').trim()
  if (!orderId) return { ok: false, error: 'Comanda não informada' }
  const customer = parseNfseCustomer(formData)
  if (typeof customer === 'string') return { ok: false, error: customer }

  const outcome = await invokeNfse({
    action: 'issue',
    orgId: r.ctx.membership.orgId,
    orderId,
    customerTaxId: customer?.taxId ?? null,
    customerName: customer?.name ?? null,
  })
  revalidatePath(`/orders/${orderId}`)
  return outcome.ok ? { ok: true, message: 'NFS-e emitida' } : failure(outcome)
}

export async function replaceNfse(formData: FormData): Promise<NfseActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const parsed = parseNfseReplaceForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const outcome = await invokeNfse({ action: 'replace', orgId: r.ctx.membership.orgId, ...parsed })
  revalidatePath(`/orders/${parsed.orderId}`)
  return outcome.ok ? { ok: true, message: 'NFS-e substituída' } : failure(outcome)
}

export async function cancelNfse(formData: FormData): Promise<NfseActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const parsed = parseNfseCancelForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const outcome = await invokeNfse({
    action: 'cancel',
    orgId: r.ctx.membership.orgId,
    documentId: parsed.documentId,
    reason: parsed.reason,
    description: parsed.description,
  })
  revalidatePath(`/orders/${parsed.orderId}`)
  return outcome.ok ? { ok: true, message: 'NFS-e cancelada' } : failure(outcome)
}
