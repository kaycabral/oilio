'use server'

import { sessionDb } from '@/shared/db/client'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { type RequireCtxResult, requireOrgCtx } from '@/shared/org/membership'
import { logger } from '@cbrl/log'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { normalizeCashBarberCustomer } from '../core/cashbarber-customer'
import {
  attachAddresses,
  type CustomerImportSummary,
  planCustomerImport,
} from '../core/customer-import-plan'
import {
  CashBarberError,
  type CashBarberLoginFailure,
  fetchCashBarberCustomerDetails,
  fetchCashBarberCustomerList,
  loginCashBarber,
} from './cashbarber-client'
import { loadExistingCustomers } from './load-existing-customers'

export type ImportPreviewState =
  | { status: 'idle' }
  | { status: 'error'; error: string; email?: string }
  | { status: 'preview'; importId: string; summary: CustomerImportSummary }

export type ImportApplyState =
  | { status: 'idle' }
  | { status: 'error'; error: string }
  | { status: 'applied'; created: number; filled: number; linked: number; overQuota: number }

const AppliedCounts = z.object({
  created: z.number(),
  filled: z.number(),
  linked: z.number(),
  overQuota: z.number(),
})

const LOGIN_ERRORS: Record<CashBarberLoginFailure, string> = {
  invalid_credentials: 'E-mail ou senha do Cash Barber incorretos.',
  second_factor:
    'Essa conta do Cash Barber pede verificação em duas etapas, que ainda não suportamos. Fale com o suporte.',
  password_change:
    'O Cash Barber está pedindo uma senha nova. Troque a senha por lá e tente de novo aqui.',
  unavailable: 'Não conseguimos falar com o Cash Barber agora. Tente de novo em alguns minutos.',
}

function describeError(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.map((i) => i.path.join('.')).join(';')
  if (error instanceof Error) return error.name
  return 'unknown'
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value : ''
}

async function requireOwner(): Promise<RequireCtxResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return r
  if (r.ctx.membership.role !== 'owner') {
    return { ok: false, error: 'Só o dono do negócio pode importar dados.' }
  }
  return r
}

export async function previewCashBarberImport(
  _prev: ImportPreviewState,
  formData: FormData,
): Promise<ImportPreviewState> {
  const r = await requireOwner()
  if (!r.ok) return { status: 'error', error: r.error }

  const email = field(formData, 'email').trim()
  const password = field(formData, 'password')
  if (!email || !password) {
    return { status: 'error', error: 'Informe o e-mail e a senha do Cash Barber.' }
  }

  const orgId = r.ctx.membership.orgId
  const db = await sessionDb()
  let plan
  try {
    const token = await loginCashBarber(email, password)
    const list = await fetchCashBarberCustomerList(token)
    const [existing, quota] = await Promise.all([
      loadExistingCustomers(orgId),
      db.rpc('customer_quota_left', { p_org_id: orgId }),
    ])
    if (quota.error) throw quota.error
    const draft = planCustomerImport(
      list.map((item) => normalizeCashBarberCustomer(item)),
      existing,
      quota.data,
    )
    const wanted = new Set(draft.ops.map((op) => op.externalId))
    const details = await fetchCashBarberCustomerDetails(
      token,
      list.filter((item) => wanted.has(String(item.id))),
    )
    plan = attachAddresses(
      draft,
      details.map((item) => normalizeCashBarberCustomer(item)),
    )
  } catch (error) {
    const reason = error instanceof CashBarberError ? error.reason : 'unavailable'
    if (!(error instanceof CashBarberError)) {
      logger.warn('cashbarber import failed', { error: describeError(error) })
    }
    return { status: 'error', error: LOGIN_ERRORS[reason], email }
  }

  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)

  const importId = newId()
  const { error } = await db.from('data_imports').insert({
    org_id: orgId,
    id: importId,
    source: 'cashbarber',
    entity: 'customers',
    status: 'preview',
    plan: plan.ops,
    summary: plan.summary,
    home_unit_id: activeUnitId ?? null,
    created_by: r.ctx.session.uid,
  })
  if (error) return { status: 'error', error: messageForCategory(classifyError(error)) }

  return { status: 'preview', importId, summary: plan.summary }
}

export async function applyDataImport(
  _prev: ImportApplyState,
  formData: FormData,
): Promise<ImportApplyState> {
  const r = await requireOwner()
  if (!r.ok) return { status: 'error', error: r.error }
  const importId = field(formData, 'importId')
  if (!importId) return { status: 'error', error: 'Importação inválida.' }

  const db = await sessionDb()
  const { data, error } = await db.rpc('apply_customer_import', {
    p_org_id: r.ctx.membership.orgId,
    p_import_id: importId,
  })
  if (error) return { status: 'error', error: messageForCategory(classifyError(error)) }
  const counts = AppliedCounts.parse(data)
  revalidatePath('/customers')
  return { status: 'applied', ...counts }
}

export async function discardDataImport(formData: FormData): Promise<void> {
  const r = await requireOwner()
  if (!r.ok) return
  const importId = field(formData, 'importId')
  if (!importId) return
  const db = await sessionDb()
  must(
    await db.rpc('discard_data_import', {
      p_org_id: r.ctx.membership.orgId,
      p_import_id: importId,
    }),
  )
}
