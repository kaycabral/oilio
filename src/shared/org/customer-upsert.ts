import { type Attribution } from '@/domain'
import { freeQuotaMessage } from '@/shared/billing/free-quota'
import { sessionDb } from '@/shared/db/client'
import {
  CUSTOMERS_ORG_MOBILE_UNIQUE,
  isFreeQuotaRefusal,
  isUniqueViolation,
} from '@/shared/db/errors'
import { toJsonOrNull } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { normalizeBrazilMobile } from '@cbrl/br/phone'

const WHATSAPP_IN_USE_ERROR =
  'Esse WhatsApp já está cadastrado em um cliente deste estabelecimento. Busque o cliente na lista.'

export type { StoredCustomer } from '@/domain'

export type UpsertCustomerInput = {
  orgId: string
  name: string
  mobileRaw: string
  email: string | null
  birthDate: string | null
  acquisition?: Attribution | null
}

export type UpsertCustomerResult =
  { ok: true; customerId: string; userId: string } | { ok: false; error: string }

/** @remarks
 * Registers a customer who has no account yet (`register_customer`): an
 * unclaimed `users` row, the org's customer and its link, in one transaction.
 * The database requires `canManageCustomers` on the org.
 */
export async function upsertCustomerWithUser(
  input: UpsertCustomerInput,
): Promise<UpsertCustomerResult> {
  const mobile = normalizeBrazilMobile(input.mobileRaw)
  if (!mobile) {
    return { ok: false, error: 'Informe um celular com DDD e 9 dígitos (ex.: 11 91234-5678)' }
  }

  const db = await sessionDb()
  const { data, error } = await db.rpc('register_customer', {
    p_org_id: input.orgId,
    p_name: input.name,
    p_mobile: mobile,
    p_email: input.email ?? undefined,
    p_birth_date: input.birthDate ?? undefined,
    p_acquisition: toJsonOrNull(input.acquisition ?? null) ?? undefined,
  })
  if (error) {
    if (isUniqueViolation(error, CUSTOMERS_ORG_MOBILE_UNIQUE)) {
      return { ok: false, error: WHATSAPP_IN_USE_ERROR }
    }
    if (isFreeQuotaRefusal(error)) {
      return { ok: false, error: await freeQuotaMessage('customers') }
    }
    return { ok: false, error: messageForCategory(classifyError(error)) }
  }
  const row = data[0]
  if (!row) throw new Error('Customer registration returned no row')
  return { ok: true, customerId: row.customer_id, userId: row.user_id }
}

/** @remarks
 * Makes the session user `userId` a customer of `orgId` (`join_org_as_customer`),
 * linking the org; idempotent.
 */
export async function ensureSelfSignupCustomer(
  orgId: string,
  userId: string,
  acquisition: Attribution | null = null,
): Promise<{ customerId: string; created: boolean }> {
  if (!userId) throw new Error('Missing user')
  const db = await sessionDb()
  const rows = must(
    await db.rpc('join_org_as_customer', {
      p_org_id: orgId,
      p_acquisition: toJsonOrNull(acquisition) ?? undefined,
    }),
  )
  const row = rows[0]
  if (!row) throw new Error('Customer registration returned no row')
  return { customerId: row.customer_id, created: row.created }
}
