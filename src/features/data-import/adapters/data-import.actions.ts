'use server'

import { ReviewChoices } from '@/features/data-import/core/catalog-review'
import { sessionDb } from '@/shared/db/client'
import { sqlStateOf } from '@/shared/db/errors'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { type RequireCtxResult, requireOrgCtx } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { type OpenImport, readImport } from './open-import'
import { loginToSource, type SourceLoginFailure } from './source-login'

export type ImportStartState =
  | { status: 'idle' }
  | { status: 'error'; error: string; email?: string }
  | { status: 'started'; importId: string; entity: 'customers' | 'catalog' }

export type CatalogApplyState =
  | { status: 'idle' }
  | { status: 'error'; error: string }
  | {
      status: 'applied'
      created: number
      linked: number
      skipped: number
      overQuota: number
      pendingNcm: number
    }

const CatalogAppliedCounts = z.object({
  created: z.number(),
  linked: z.number(),
  skipped: z.number(),
  overQuota: z.number(),
  pendingNcm: z.number(),
})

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

const PG_OBJECT_IN_USE = '55006'

const LOGIN_ERRORS: Record<SourceLoginFailure, string> = {
  invalid_credentials: 'E-mail ou senha do Cash Barber incorretos.',
  second_factor:
    'Essa conta do Cash Barber pede verificação em duas etapas, que ainda não suportamos. Fale com o suporte.',
  password_change:
    'O Cash Barber está pedindo uma senha nova. Troque a senha por lá e tente de novo aqui.',
  unavailable: 'Não conseguimos falar com o Cash Barber agora. Tente de novo em alguns minutos.',
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value : ''
}

async function requireOwner(): Promise<RequireCtxResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return r
  if (r.ctx.membership.accessKind !== 'owner') {
    return { ok: false, error: 'Só o dono do negócio pode importar dados.' }
  }
  return r
}

export async function startCashBarberImport(
  _prev: ImportStartState,
  formData: FormData,
): Promise<ImportStartState> {
  const r = await requireOwner()
  if (!r.ok) return { status: 'error', error: r.error }

  const email = field(formData, 'email').trim()
  const password = field(formData, 'password')
  if (!email || !password) {
    return { status: 'error', error: 'Informe o e-mail e a senha do Cash Barber.' }
  }

  const login = await loginToSource('cashbarber', email, password)
  if (!login.ok) return { status: 'error', error: LOGIN_ERRORS[login.failure], email }

  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  const entity = field(formData, 'entity') === 'catalog' ? 'catalog' : 'customers'
  if (entity === 'catalog' && activeUnitId === null) {
    return { status: 'error', error: 'Cadastre uma unidade antes de importar o catálogo.', email }
  }
  const db = await sessionDb()
  const { data, error } =
    entity === 'catalog' && activeUnitId !== null
      ? await db.rpc('start_catalog_import', {
          p_org_id: r.ctx.membership.orgId,
          p_session: login.session,
          p_unit_id: activeUnitId,
        })
      : await db.rpc('start_customer_import', {
          p_org_id: r.ctx.membership.orgId,
          p_session: login.session,
          p_home_unit_id: activeUnitId ?? undefined,
        })
  if (error) {
    if (sqlStateOf(error) === PG_OBJECT_IN_USE) {
      return { status: 'error', error: 'Já tem uma importação em andamento. Aguarde ela terminar.' }
    }
    return { status: 'error', error: messageForCategory(classifyError(error)) }
  }
  return { status: 'started', importId: data, entity }
}

export async function readDataImport(importId: string): Promise<OpenImport | null> {
  const r = await requireOwner()
  if (!r.ok || !importId) return null
  return readImport(r.ctx.membership.orgId, importId)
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

function parseChoices(raw: string): z.infer<typeof ReviewChoices> | null {
  try {
    const parsed = ReviewChoices.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export async function applyCatalogImport(
  _prev: CatalogApplyState,
  formData: FormData,
): Promise<CatalogApplyState> {
  const r = await requireOwner()
  if (!r.ok) return { status: 'error', error: r.error }
  const importId = field(formData, 'importId')
  const branchId = field(formData, 'branchId')
  const choices = parseChoices(field(formData, 'choices'))
  if (!importId || choices === null) return { status: 'error', error: 'Importação inválida.' }
  if (!branchId) return { status: 'error', error: 'Escolha de qual filial vem o estoque.' }

  const db = await sessionDb()
  const { data, error } = await db.rpc('apply_catalog_import', {
    p_org_id: r.ctx.membership.orgId,
    p_import_id: importId,
    p_branch_id: branchId,
    p_choices: choices,
  })
  if (error) return { status: 'error', error: messageForCategory(classifyError(error)) }
  revalidatePath('/catalog')
  return { status: 'applied', ...CatalogAppliedCounts.parse(data) }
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
