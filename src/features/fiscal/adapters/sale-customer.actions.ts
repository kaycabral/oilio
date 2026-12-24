'use server'

import { noteBuyerTaxId, type SaleCustomer } from '@/features/fiscal/core/note-buyer'
import { sessionDb } from '@/shared/db/client'
import { requireCan } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

export type SaleCustomerResult =
  | { readonly ok: true; readonly customer: SaleCustomer | null }
  | { readonly ok: false; readonly error: string }

export type SaleCustomerWrite =
  { readonly ok: true } | { readonly ok: false; readonly error: string }

const Id = z.string().min(1).max(64)

const FoundCustomer = z.object({
  id: z.string(),
  name: z.string(),
  mobile: z.string(),
  taxId: z.string().nullable(),
})

const LOOKUP_FAILED = 'Não foi possível buscar o cliente'

/** @remarks Finds a customer of the unit for the sale, by id (the customer picked) or by the CPF/CNPJ typed for the note. Never creates one. */
export async function findSaleCustomer(input: {
  unitId: string
  customerId?: string
  taxId?: string
}): Promise<SaleCustomerResult> {
  const unitId = Id.safeParse(input.unitId)
  const customerId = input.customerId === undefined ? null : Id.safeParse(input.customerId)
  if (!unitId.success || (customerId !== null && !customerId.success)) {
    return { ok: false, error: LOOKUP_FAILED }
  }
  const taxId = input.taxId === undefined ? null : noteBuyerTaxId(input.taxId)
  if (customerId === null && taxId === null) return { ok: true, customer: null }
  const access = await requireCan('canCharge')
  if (!access.ok) return { ok: false, error: access.error }
  const db = await sessionDb()
  const { data, error } = await db.rpc('sale_customer', {
    p_org_id: access.ctx.membership.orgId,
    p_unit_id: unitId.data,
    p_customer_id: customerId?.data ?? '',
    p_tax_id: taxId ?? '',
  })
  if (error) return { ok: false, error: LOOKUP_FAILED }
  const found = FoundCustomer.safeParse(data)
  return { ok: true, customer: found.success ? found.data : null }
}

const SAVE_ERRORS: Record<string, string> = {
  '23505': 'Este CPF já está no cadastro de outro cliente.',
  '42501': 'Você não pode alterar o cadastro deste cliente.',
}

/** @remarks Saves the CPF typed for the note on a customer that has none (one tap, optional). */
export async function saveCustomerCpf(customerId: string, cpf: string): Promise<SaleCustomerWrite> {
  const id = Id.safeParse(customerId)
  const taxId = noteBuyerTaxId(cpf)
  if (!id.success || taxId === null || taxId.length !== 11) {
    return { ok: false, error: 'CPF inválido' }
  }
  const access = await requireCan('canCharge')
  if (!access.ok) return { ok: false, error: access.error }
  const db = await sessionDb()
  const { error } = await db.rpc('save_customer_tax_id', {
    p_org_id: access.ctx.membership.orgId,
    p_customer_id: id.data,
    p_tax_id: taxId,
  })
  if (error) {
    return {
      ok: false,
      error: SAVE_ERRORS[error.code] ?? 'Não foi possível salvar o CPF no cadastro',
    }
  }
  revalidatePath('/customers')
  return { ok: true }
}

const LINK_ERRORS: Record<string, string> = {
  '40001': 'A venda mudou. Recarregue e tente de novo.',
  order_has_plan_items: 'Venda com item do plano: o cliente não muda aqui.',
}

/** @remarks Links a closed sale without customer to the customer found by the CPF on the note, or undoes that link (`expectedCustomerId` is the customer the sale has now). The page is not revalidated here: the sale dialog remounts on a new version and would drop the undo; issuing the note refreshes it. */
export async function linkSaleCustomer(input: {
  orderId: string
  customerId: string | null
  expectedCustomerId: string | null
}): Promise<SaleCustomerWrite> {
  const orderId = Id.safeParse(input.orderId)
  const customerId = Id.nullable().safeParse(input.customerId)
  const expected = Id.nullable().safeParse(input.expectedCustomerId)
  if (!orderId.success || !customerId.success || !expected.success) {
    return { ok: false, error: 'Venda inválida' }
  }
  const access = await requireCan('canCharge')
  if (!access.ok) return { ok: false, error: access.error }
  const db = await sessionDb()
  const { error } = await db.rpc('link_order_customer', {
    p_org_id: access.ctx.membership.orgId,
    p_order_id: orderId.data,
    p_customer_id: customerId.data ?? '',
    p_expected_customer_id: expected.data ?? '',
  })
  if (error) {
    const known = LINK_ERRORS[error.code] ?? LINK_ERRORS[error.message]
    return { ok: false, error: known ?? 'Não foi possível vincular o cliente' }
  }
  return { ok: true }
}
