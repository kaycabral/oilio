'use server'

import { isUnitPubliclyLive } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { isForeignKeyViolation } from '@/shared/db/errors'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { getCustomerUserId } from '@/shared/org/customer-read'
import { upsertCustomerWithUser } from '@/shared/org/customer-upsert'
import { getCustomerDeletionImpact, type CustomerDeletionImpact } from '@/shared/org/delete-guard'
import { guardCapability, requireManagerCtx } from '@/shared/org/membership'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import { eraseCustomerCascadeInOrg } from '@/shared/privacy/erase-customer-cascade'
import { emitClientFunnelEvent } from '@/shared/product'
import { revalidatePath } from 'next/cache'

export type CustomerMutationResult = { ok: true } | { ok: false; error: string }

export type RecordClientInviteResult = { ok: true } | { ok: false; error: string }

export type RegisterWalkInCustomerResult =
  { ok: true; customerId: string } | { ok: false; error: string }

export async function registerWalkInCustomer(input: {
  name: string
  mobile: string
}): Promise<RegisterWalkInCustomerResult> {
  const r = await guardCapability('canManageCustomers')
  if (!r.ok) return r

  const name = input.name.trim().replace(/\s+/g, ' ')
  if (name.length < 2) return { ok: false, error: 'Informe o nome do cliente' }
  if (name.length > 120) return { ok: false, error: 'Nome muito longo' }

  const result = await upsertCustomerWithUser({
    orgId: r.ctx.membership.orgId,
    name,
    mobileRaw: input.mobile,
    email: null,
    birthDate: null,
  })
  if (!result.ok) return result

  revalidatePath('/customers')
  return { ok: true, customerId: result.customerId }
}

export async function recordClientInviteIssued(input: {
  unitSlug: string
}): Promise<RecordClientInviteResult> {
  const r = await guardCapability('canManageCustomers')
  if (!r.ok) return r

  const orgId = r.ctx.membership.orgId
  const unitSlug = input.unitSlug.trim()
  if (unitSlug.length === 0) return { ok: false, error: 'Selecione a unidade do convite' }

  const units = await listUnitsForOrg(orgId)
  const unit = units.find((u) => u.slug === unitSlug)
  if (!unit) return { ok: false, error: 'Unidade não encontrada' }
  if (!isUnitPubliclyLive(unit)) {
    return { ok: false, error: 'Essa unidade ainda não está com agendamento público ativo' }
  }

  await emitClientFunnelEvent({
    event: 'client_invite_issued',
    orgId,
    unitId: unit.id,
    actorId: r.ctx.session.uid,
    intent: 'signup',
    source: 'whatsapp',
    medium: 'invite',
  })

  return { ok: true }
}

export async function getCustomerDeletionImpactAction(
  customerId: string,
): Promise<CustomerDeletionImpact | { error: string }> {
  const r = await requireManagerCtx()
  if (!r.ok) return { error: r.error }
  if (!customerId) return { error: 'Cliente inválido' }
  return getCustomerDeletionImpact(r.ctx.membership.orgId, customerId)
}

export async function deleteCustomer(customerId: string): Promise<CustomerMutationResult> {
  const r = await requireManagerCtx()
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
        .update({ deactivated_at: now, updated_at: now })
        .eq('org_id', orgId)
        .eq('id', customerId),
    )
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
  revalidatePath('/customers')
  return { ok: true }
}
