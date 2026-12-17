'use server'

import { Address, isUnitPubliclyLive, parseBirthDate, TaxIdentity } from '@/domain'
import {
  customerProfileFrom,
  parseCustomerProfile,
  type CustomerProfile,
  type CustomerProfileInput,
} from '@/features/customers/core/customer-profile'
import { generateInviteToken } from '@/features/invites/adapters/invite-token'
import { assertFreeQuota, freeQuotaMessage } from '@/shared/billing/free-quota'
import { sessionDb } from '@/shared/db/client'
import {
  CUSTOMERS_ORG_MOBILE_UNIQUE,
  CUSTOMERS_ORG_TAX_ID_UNIQUE,
  isForeignKeyViolation,
  isFreeQuotaRefusal,
  isInsufficientPrivilege,
  isUniqueViolation,
} from '@/shared/db/errors'
import { toJsonOrNull } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import type { CustomerClaim } from '@/shared/invite/client-invite'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { claimCustomerHomeUnit, getCustomerUserId } from '@/shared/org/customer-read'
import { upsertCustomerWithUser } from '@/shared/org/customer-upsert'
import { getCustomerDeletionImpact, type CustomerDeletionImpact } from '@/shared/org/delete-guard'
import { guardCapability, requireCan } from '@/shared/org/membership'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import { eraseCustomerCascadeInOrg } from '@/shared/privacy/erase-customer-cascade'
import { emitClientFunnelEvent } from '@/shared/product'
import { normalizeBrazilMobile } from '@cbrl/br/phone'
import { revalidatePath } from 'next/cache'

export type CustomerMutationResult = { ok: true } | { ok: false; error: string }

export type IssueCustomerInviteResult =
  { ok: true; claim: CustomerClaim | null } | { ok: false; error: string }

export type CustomerFormInput = {
  name: string
  mobile: string
  birthDate: string
}

export type RegisterWalkInCustomerResult =
  { ok: true; customerId: string } | { ok: false; error: string }

type ParsedCustomerForm = { name: string; mobile: string | null; birthDate: string | null }

function parseCustomerForm(
  input: CustomerFormInput,
  mobileOptional = false,
): ParsedCustomerForm | { error: string } {
  const name = input.name.trim().replace(/\s+/g, ' ')
  if (name.length < 2) return { error: 'Informe o nome do cliente' }
  if (name.length > 120) return { error: 'Nome muito longo' }
  const mobile =
    mobileOptional && input.mobile.trim() === '' ? null : normalizeBrazilMobile(input.mobile)
  if (!mobile && !mobileOptional) {
    return { error: 'Informe um WhatsApp com DDD e 9 dígitos (ex.: 11 91234-5678)' }
  }
  if (mobile === null && input.mobile.trim() !== '') {
    return { error: 'Informe um WhatsApp com DDD e 9 dígitos (ex.: 11 91234-5678)' }
  }
  const birth = parseBirthDate(input.birthDate)
  if (!birth.ok) return { error: birth.error }
  return { name, mobile, birthDate: birth.value }
}

function parseInviteForm(
  input: CustomerFormInput,
): { name: string | null; mobile: string; birthDate: string | null } | { error: string } {
  const name = input.name.trim().replace(/\s+/g, ' ')
  if (name.length === 1) return { error: 'Informe o nome do cliente' }
  if (name.length > 120) return { error: 'Nome muito longo' }
  const mobile = normalizeBrazilMobile(input.mobile)
  if (!mobile) return { error: 'Informe um WhatsApp com DDD e 9 dígitos (ex.: 11 91234-5678)' }
  const birth = parseBirthDate(input.birthDate)
  if (!birth.ok) return { error: birth.error }
  return { name: name.length === 0 ? null : name, mobile, birthDate: birth.value }
}

export async function registerWalkInCustomer(
  input: CustomerFormInput,
): Promise<RegisterWalkInCustomerResult> {
  const r = await guardCapability('canManageCustomers')
  if (!r.ok) return r

  const parsed = parseCustomerForm(input)
  if ('error' in parsed) return { ok: false, error: parsed.error }

  const quotaError = await assertFreeQuota(r.ctx.membership.orgId, 'customers')
  if (quotaError) return { ok: false, error: quotaError }

  const result = await upsertCustomerWithUser({
    orgId: r.ctx.membership.orgId,
    name: parsed.name,
    mobileRaw: parsed.mobile ?? '',
    email: null,
    birthDate: parsed.birthDate,
  })
  if (!result.ok) return result

  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  if (activeUnitId) {
    await claimCustomerHomeUnit(r.ctx.membership.orgId, result.customerId, activeUnitId)
  }

  revalidatePath('/customers')
  return { ok: true, customerId: result.customerId }
}

export async function updateCustomer(
  customerId: string,
  input: CustomerFormInput,
): Promise<CustomerMutationResult> {
  const r = await guardCapability('canManageCustomers')
  if (!r.ok) return r
  if (!customerId) return { ok: false, error: 'Cliente inválido' }

  const parsed = parseCustomerForm(input, true)
  if ('error' in parsed) return { ok: false, error: parsed.error }

  const db = await sessionDb()
  const { error } = await db.rpc('update_customer', {
    p_org_id: r.ctx.membership.orgId,
    p_customer_id: customerId,
    p_name: parsed.name,
    p_mobile: parsed.mobile ?? '',
    p_birth_date: parsed.birthDate ?? undefined,
  })
  if (error) {
    if (isUniqueViolation(error, CUSTOMERS_ORG_MOBILE_UNIQUE)) {
      return {
        ok: false,
        error: 'Esse WhatsApp já está cadastrado em outro cliente deste estabelecimento.',
      }
    }
    if (isInsufficientPrivilege(error)) {
      return {
        ok: false,
        error: 'Esse cliente tem conta própria e mantém os próprios dados.',
      }
    }
    return { ok: false, error: messageForCategory(classifyError(error)) }
  }

  revalidatePath('/customers')
  return { ok: true }
}

export async function issueCustomerInvite(input: {
  unitSlug: string
  customer: CustomerFormInput
}): Promise<IssueCustomerInviteResult> {
  const r = await guardCapability('canManageCustomers')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId
  const unitSlug = input.unitSlug.trim()
  if (unitSlug.length === 0) return { ok: false, error: 'Selecione a unidade do convite' }

  const parsed = parseInviteForm(input.customer)
  if ('error' in parsed) return { ok: false, error: parsed.error }

  const quotaError = await assertFreeQuota(orgId, 'customers')
  if (quotaError) return { ok: false, error: quotaError }

  const units = await listUnitsForOrg(orgId)
  const unit = units.find((u) => u.slug === unitSlug)
  if (!unit) return { ok: false, error: 'Unidade não encontrada' }
  if (!isUnitPubliclyLive(unit)) {
    return { ok: false, error: 'Essa unidade ainda não está com agendamento público ativo' }
  }

  const { raw, hash } = generateInviteToken()
  const db = await sessionDb()
  const { data, error } = await db.rpc('issue_customer_invite', {
    p_org_id: orgId,
    p_unit_id: unit.id,
    p_name: parsed.name ?? undefined,
    p_mobile: parsed.mobile ?? '',
    p_token_hash: hash,
    p_birth_date: parsed.birthDate ?? undefined,
  })
  if (error) {
    if (isFreeQuotaRefusal(error)) return { ok: false, error: await freeQuotaMessage('customers') }
    return { ok: false, error: messageForCategory(classifyError(error)) }
  }
  const row = data[0]
  if (!row) return { ok: false, error: 'Não foi possível gerar o convite' }

  await emitClientFunnelEvent({
    event: 'client_invite_issued',
    orgId,
    unitId: unit.id,
    actorId: r.ctx.session.uid,
    intent: 'signup',
    source: 'whatsapp',
    medium: 'invite',
  })

  revalidatePath('/customers')
  return {
    ok: true,
    claim: { customerId: row.customer_id, token: raw },
  }
}

export async function getCustomerDeletionImpactAction(
  customerId: string,
): Promise<CustomerDeletionImpact | { error: string }> {
  const r = await requireCan('canManageCustomers')
  if (!r.ok) return { error: r.error }
  if (!customerId) return { error: 'Cliente inválido' }
  return getCustomerDeletionImpact(r.ctx.membership.orgId, customerId)
}

export async function deleteCustomer(customerId: string): Promise<CustomerMutationResult> {
  const r = await requireCan('canManageCustomers')
  if (!r.ok) return r
  if (!customerId) return { ok: false, error: 'Cliente inválido' }
  const orgId = r.ctx.membership.orgId

  const userId = await getCustomerUserId(orgId, customerId)
  if (userId === null) return { ok: false, error: 'Cliente não encontrado' }

  const impact = await getCustomerDeletionImpact(orgId, customerId)

  if (impact.openComandas > 0) {
    return {
      ok: false,
      error: 'Cliente com comanda aberta. Feche ou cancele a comanda antes de excluir.',
    }
  }

  if (!impact.hasFootprint) {
    try {
      const db = await sessionDb()
      must(await db.from('customers').delete().eq('org_id', orgId).eq('id', customerId))
    } catch (err) {
      if (isForeignKeyViolation(err)) {
        return {
          ok: false,
          error:
            'Não é possível excluir este cliente: há registros vinculados a ele (vendas, cobranças, assinaturas ou agendamentos).',
        }
      }
      return { ok: false as const, error: messageForCategory(classifyError(err)) }
    }
    revalidatePath('/customers')
    return { ok: true }
  }

  await eraseCustomerCascadeInOrg(orgId, userId, r.ctx.session.uid)

  const now = new Date().toISOString()
  try {
    const db = await sessionDb()
    must(
      await db
        .from('customers')
        .update({ deactivated_at: now })
        .eq('org_id', orgId)
        .eq('id', customerId),
    )
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
  revalidatePath('/customers')
  return { ok: true }
}

export async function updateCustomerProfile(
  customerId: string,
  input: CustomerProfileInput,
): Promise<CustomerMutationResult> {
  const r = await guardCapability('canManageCustomers')
  if (!r.ok) return r
  if (!customerId) return { ok: false, error: 'Cliente inválido' }

  const parsed = parseCustomerProfile(input)
  if (!parsed.ok) return parsed

  const db = await sessionDb()
  const { error } = await db.rpc('update_customer_profile', {
    p_org_id: r.ctx.membership.orgId,
    p_customer_id: customerId,
    p_email: parsed.profile.email ?? '',
    p_tax_id: parsed.profile.taxId ?? '',
    p_address: toJsonOrNull(parsed.profile.address),
    p_legal_name: parsed.profile.legalName ?? '',
    p_ie_indicator: parsed.profile.ieIndicator,
    p_state_registration: parsed.profile.stateRegistration ?? '',
  })
  if (error) {
    if (isUniqueViolation(error, CUSTOMERS_ORG_TAX_ID_UNIQUE)) {
      return {
        ok: false,
        error: 'Esse CPF/CNPJ já está cadastrado em outro cliente deste estabelecimento.',
      }
    }
    if (isInsufficientPrivilege(error)) {
      return { ok: false, error: 'Esse cliente tem conta própria e mantém os próprios dados.' }
    }
    return { ok: false, error: messageForCategory(classifyError(error)) }
  }

  revalidatePath('/customers')
  return { ok: true }
}

export async function getCustomerProfile(
  customerId: string,
): Promise<{ ok: true; profile: CustomerProfile } | { ok: false; error: string }> {
  const r = await guardCapability('canManageCustomers')
  if (!r.ok) return r
  const userId = await getCustomerUserId(r.ctx.membership.orgId, customerId)
  if (userId === null) return { ok: false, error: 'Cliente não encontrado' }

  const db = await sessionDb()
  const { data, error } = await db
    .from('users')
    .select('email, tax_identity, address')
    .eq('uid', userId)
    .maybeSingle()
  if (error) return { ok: false, error: messageForCategory(classifyError(error)) }
  const tax = TaxIdentity.safeParse(data?.tax_identity ?? null)
  const address = Address.safeParse(data?.address ?? null)
  return {
    ok: true,
    profile: customerProfileFrom({
      email: data?.email ?? null,
      taxIdentity: tax.success ? tax.data : null,
      address: address.success ? address.data : null,
    }),
  }
}
