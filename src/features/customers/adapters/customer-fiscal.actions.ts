'use server'

import {
  parseCustomerProfile,
  prefillFromRegistry,
  readCustomerProfileForm,
  registryLookupTarget,
  type CustomerProfile,
} from '@/features/customers/core/customer-profile'
import { lookupCompanyRegistry } from '@/features/fiscal/adapters/registry-refresh'
import { freeQuotaMessage } from '@/shared/billing/free-quota'
import { sessionDb } from '@/shared/db/client'
import {
  CUSTOMERS_ORG_TAX_ID_UNIQUE,
  isFreeQuotaRefusal,
  isInsufficientPrivilege,
  isUniqueViolation,
} from '@/shared/db/errors'
import { toJsonOrNull } from '@/shared/db/mappers/json'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { hasMembershipCapability, requireOrgCtx } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'

export type CustomerFiscalResult =
  { ok: true; message?: string; id?: string } | { ok: false; error: string }

type Ctx = Extract<Awaited<ReturnType<typeof requireOrgCtx>>, { ok: true }>['ctx']

async function fiscalCtx(): Promise<{ ok: true; ctx: Ctx } | { ok: false; error: string }> {
  const r = await requireOrgCtx()
  if (!r.ok) return r
  const m = r.ctx.membership
  if (
    !hasMembershipCapability(m, 'canManageCustomers') &&
    !hasMembershipCapability(m, 'canCharge')
  ) {
    return { ok: false, error: 'Você não tem permissão para isso.' }
  }
  return r
}

function failure(error: { code?: string; message: string }): CustomerFiscalResult {
  if (isUniqueViolation(error, CUSTOMERS_ORG_TAX_ID_UNIQUE)) {
    return { ok: false, error: 'Esse CPF/CNPJ já está cadastrado em outro cliente.' }
  }
  if (isInsufficientPrivilege(error)) {
    return {
      ok: false,
      error:
        'Esse cliente tem conta própria e mantém os próprios dados. Peça para ele completar o cadastro.',
    }
  }
  return { ok: false, error: messageForCategory(classifyError(error)) }
}

function profileArgs(profile: CustomerProfile) {
  return {
    p_email: profile.email ?? '',
    p_tax_id: profile.taxId ?? '',
    p_address: toJsonOrNull(profile.address),
    p_legal_name: profile.legalName ?? '',
    p_ie_indicator: profile.ieIndicator,
    p_state_registration: profile.stateRegistration ?? '',
  }
}

function prefillInBackground(
  orgId: string,
  unitId: string | null,
  customerId: string,
  profile: CustomerProfile,
): void {
  const target = registryLookupTarget(profile)
  if (!target || !unitId) return
  after(async () => {
    const filled = prefillFromRegistry(profile, await lookupCompanyRegistry(orgId, unitId, target))
    if (!filled) return
    const db = await sessionDb()
    await db.rpc('update_customer_profile', {
      p_org_id: orgId,
      p_customer_id: customerId,
      ...profileArgs(filled),
    })
  })
}

function revalidate(formData: FormData): void {
  const orderId = formString(formData, 'orderId').trim()
  if (orderId) revalidatePath(`/orders/${orderId}`)
  revalidatePath('/customers')
}

export async function saveCustomerFiscal(formData: FormData): Promise<CustomerFiscalResult> {
  const r = await fiscalCtx()
  if (!r.ok) return r
  const customerId = formString(formData, 'customerId').trim()
  if (!customerId) return { ok: false, error: 'Cliente não informado' }
  const parsed = parseCustomerProfile(readCustomerProfileForm(formData))
  if (!parsed.ok) return parsed

  const db = await sessionDb()
  const { error } = await db.rpc('update_customer_profile', {
    p_org_id: r.ctx.membership.orgId,
    p_customer_id: customerId,
    ...profileArgs(parsed.profile),
  })
  if (error) return failure(error)
  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  prefillInBackground(r.ctx.membership.orgId, activeUnitId, customerId, parsed.profile)
  revalidate(formData)
  return { ok: true, message: 'Dados do cliente salvos', id: customerId }
}

export async function registerFiscalCustomer(formData: FormData): Promise<CustomerFiscalResult> {
  const r = await fiscalCtx()
  if (!r.ok) return r
  const parsed = parseCustomerProfile(readCustomerProfileForm(formData))
  if (!parsed.ok) return parsed
  if (!parsed.profile.taxId) return { ok: false, error: 'Informe o CPF ou o CNPJ' }
  const name = formString(formData, 'name').trim() || (parsed.profile.legalName ?? '')
  if (name.length < 2) return { ok: false, error: 'Informe o nome do cliente' }

  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  const db = await sessionDb()
  const { data, error } = await db.rpc('register_fiscal_customer', {
    p_org_id: r.ctx.membership.orgId,
    p_unit_id: activeUnitId ?? '',
    p_name: name,
    ...profileArgs(parsed.profile),
  })
  if (error) {
    if (isFreeQuotaRefusal(error)) return { ok: false, error: await freeQuotaMessage('customers') }
    return failure(error)
  }
  prefillInBackground(r.ctx.membership.orgId, activeUnitId, data, parsed.profile)
  revalidate(formData)
  return { ok: true, message: 'Cliente cadastrado', id: data }
}
