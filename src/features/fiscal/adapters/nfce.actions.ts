'use server'

import { isCompanyUnitFiscal } from '@/domain'
import { invokeFiscalFunction } from '@/features/fiscal/adapters/invoke-fiscal-function'
import { parseDerivedTaxationForm } from '@/features/fiscal/core/derived-taxation'
import { type FiscalFunctionOutcome } from '@/features/fiscal/core/fiscal-function'
import { registryMessage } from '@/features/fiscal/core/fiscal-setup'
import {
  CANCEL_REASON_MAX,
  CANCEL_REASON_MIN,
  nfceErrorMessage,
  parseNfceRetailForm,
  parseNfceSettingsForm,
  parseVoidNumbersForm,
  skippedNumbersNotice,
  unitStateRegistrationError,
} from '@/features/fiscal/core/nfce-form'
import { sessionDb } from '@/shared/db/client'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { getUnitById } from '@/shared/org/unit-read'
import { revalidatePath } from 'next/cache'

export type NfceActionResult = { ok: true; message?: string } | { ok: false; error: string }

type FunctionOutcome = FiscalFunctionOutcome

const MAX_CERTIFICATE_BYTES = 50_000

function invokeNfce(body: Record<string, unknown>): Promise<FunctionOutcome> {
  return invokeFiscalFunction('nfce', body)
}

function rpcCode(message: string): string {
  return message.split(/\s/)[0] ?? message
}

export async function saveNfceSettings(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseNfceSettingsForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const unit = await getUnitById(r.ctx.membership.orgId, parsed.unitId)
  if (!unit) return { ok: false, error: 'Unidade não encontrada' }
  const unitError = unitStateRegistrationError(parsed, unit.address.state)
  if (unitError) return { ok: false, error: unitError }

  const db = await sessionDb()
  const { error } = await db.rpc('save_unit_nfce_settings', {
    p_org_id: r.ctx.membership.orgId,
    p_unit_id: parsed.unitId,
    p_enabled: parsed.enabled,
    p_state_registration: parsed.stateRegistration,
    p_city_ibge_code: parsed.cityIbgeCode,
    p_series: parsed.series,
    p_next_number: parsed.nextNumber,
    p_csc_id: parsed.cscId,
    p_csc_secret: parsed.cscSecret ?? '',
    p_default_cfop: parsed.defaultCfop,
    p_default_csosn: parsed.defaultCsosn,
    p_default_pis_cofins_cst: parsed.defaultPisCofinsCst,
    p_default_icms_cst: parsed.defaultIcmsCst,
    p_default_icms_rate: parsed.defaultIcmsRate,
    p_default_pis_rate: parsed.defaultPisRate,
    p_default_cofins_rate: parsed.defaultCofinsRate,
    p_default_ibs_cbs_cst: parsed.defaultIbsCbsCst,
    p_default_ibs_cbs_classification: parsed.defaultIbsCbsClassification,
    p_simples_ibs_cbs: parsed.simplesIbsCbs,
  })
  if (error) {
    if (error.code === '23514') {
      return { ok: false, error: 'Para ativar, envie o certificado e preencha IE e município.' }
    }
    return { ok: false, error: nfceErrorMessage(rpcCode(error.message)) }
  }
  return { ok: true, message: 'Configuração salva' }
}

export async function uploadNfceCertificate(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const unitId = formString(formData, 'unitId').trim()
  const password = formString(formData, 'password')
  const file = formData.get('certificate')
  if (!unitId) return { ok: false, error: 'Unidade não informada' }
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: 'Escolha o arquivo .pfx do certificado A1' }
  }
  if (file.size > MAX_CERTIFICATE_BYTES) return { ok: false, error: 'Arquivo grande demais' }
  if (!password) return { ok: false, error: 'Informe a senha do certificado' }

  const pfxBase64 = Buffer.from(await file.arrayBuffer()).toString('base64')
  const outcome = await invokeNfce({
    action: 'certificate',
    orgId: r.ctx.membership.orgId,
    unitId,
    pfxBase64,
    password,
  })
  if (!outcome.ok) return { ok: false, error: nfceErrorMessage(outcome.error ?? '') }
  const registry = registryMessage(outcome.registry)
  return { ok: true, message: registry ? `Certificado salvo. ${registry}` : 'Certificado salvo' }
}

export async function checkNfceRegistry(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const unitId = formString(formData, 'unitId').trim()
  if (!unitId) return { ok: false, error: 'Unidade não informada' }
  const outcome = await invokeNfce({ action: 'registry', orgId: r.ctx.membership.orgId, unitId })
  if (!outcome.ok) return { ok: false, error: nfceErrorMessage(outcome.error ?? '') }
  return { ok: true, message: registryMessage(outcome.registry) ?? 'Cadastro consultado' }
}

export async function issueNfce(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const orderId = formString(formData, 'orderId').trim()
  const buyerTaxId = formString(formData, 'buyerTaxId').replace(/\D/g, '')
  if (!orderId) return { ok: false, error: 'Comanda não informada' }
  if (buyerTaxId && buyerTaxId.length !== 11 && buyerTaxId.length !== 14) {
    return { ok: false, error: 'CPF ou CNPJ inválido' }
  }

  const outcome = await invokeNfce({
    action: 'issue',
    orgId: r.ctx.membership.orgId,
    orderId,
    buyerTaxId: buyerTaxId || null,
  })
  revalidatePath(`/orders/${orderId}`)
  const skipped = skippedNumbersNotice(outcome.skippedNumbers)
  if (!outcome.ok) {
    const error = nfceErrorMessage(outcome.error ?? '', outcome.message)
    return { ok: false, error: skipped ? `${error} ${skipped}` : error }
  }
  const message =
    outcome.contingency === true
      ? 'NFC-e emitida em contingência; será transmitida em seguida'
      : 'NFC-e autorizada'
  return { ok: true, message: skipped ? `${message}. ${skipped}` : message }
}

export async function saveNfceRetailSettings(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseNfceRetailForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }
  const db = await sessionDb()
  const { error } = await db.rpc('save_unit_nfce_retail', {
    p_org_id: r.ctx.membership.orgId,
    p_unit_id: parsed.unitId,
    p_buyer_id_threshold_cents: parsed.buyerIdThresholdCents,
    p_scale_code_length: parsed.scaleCodeLength,
    p_scale_value: parsed.scaleValue,
    p_offline_contingency: parsed.offlineContingency,
    p_auto_issue: parsed.autoIssue,
  })
  if (error) return { ok: false, error: nfceErrorMessage(rpcCode(error.message)) }
  return { ok: true, message: 'Configuração de varejo salva' }
}

export async function retransmitNfce(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const orderId = formString(formData, 'orderId').trim()
  const documentId = formString(formData, 'documentId').trim()
  if (!orderId || !documentId) return { ok: false, error: 'Nota não informada' }
  const outcome = await invokeNfce({
    action: 'retransmit',
    orgId: r.ctx.membership.orgId,
    documentId,
  })
  revalidatePath(`/orders/${orderId}`)
  if (!outcome.ok) {
    return { ok: false, error: nfceErrorMessage(outcome.error ?? '', outcome.message) }
  }
  return { ok: true, message: 'NFC-e autorizada' }
}

export async function cancelNfce(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const documentId = formString(formData, 'documentId').trim()
  const orderId = formString(formData, 'orderId').trim()
  const reason = formString(formData, 'reason').trim()
  if (reason.length < CANCEL_REASON_MIN || reason.length > CANCEL_REASON_MAX) {
    return {
      ok: false,
      error: `Descreva o motivo com ${CANCEL_REASON_MIN} a ${CANCEL_REASON_MAX} caracteres`,
    }
  }

  const outcome = await invokeNfce({
    action: 'cancel',
    orgId: r.ctx.membership.orgId,
    documentId,
    reason,
  })
  revalidatePath(`/orders/${orderId}`)
  if (!outcome.ok) {
    return { ok: false, error: nfceErrorMessage(outcome.error ?? '', outcome.message) }
  }
  return { ok: true, message: 'NFC-e cancelada' }
}

export async function voidNfceNumbers(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseVoidNumbersForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const outcome = await invokeNfce({
    action: 'void',
    orgId: r.ctx.membership.orgId,
    ...parsed,
  })
  if (!outcome.ok) {
    return { ok: false, error: nfceErrorMessage(outcome.error ?? '', outcome.message) }
  }
  return { ok: true, message: 'Numeração inutilizada' }
}

export async function saveDerivedTaxation(formData: FormData): Promise<NfceActionResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const unitId = formString(formData, 'unitId')
  const unit = await getUnitById(r.ctx.membership.orgId, unitId)
  if (!unit) return { ok: false, error: 'Unidade não encontrada' }
  const regime = isCompanyUnitFiscal(unit.fiscal) ? unit.fiscal.companyProfile.taxRegime : null
  const parsed = parseDerivedTaxationForm(formData, regime)
  if (typeof parsed === 'string') return { ok: false, error: parsed }
  const db = await sessionDb()
  const { error } = await db.rpc('set_unit_derived_taxation', {
    p_org_id: r.ctx.membership.orgId,
    p_unit_id: parsed.unitId,
    p_enabled: parsed.enabled,
    p_normal_regime: parsed.normalRegime ?? undefined,
  })
  if (error) return { ok: false, error: nfceErrorMessage(rpcCode(error.message)) }
  revalidatePath('/catalog')
  return {
    ok: true,
    message: parsed.enabled
      ? 'Tributação calculada pela Oilio ligada'
      : 'Tributação calculada pela Oilio desligada',
  }
}
