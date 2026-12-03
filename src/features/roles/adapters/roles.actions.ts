'use server'

import { parseRoleForm, roleErrorMessage } from '@/features/roles/core/org-role'
import { sessionDb } from '@/shared/db/client'
import { toJsonValue } from '@/shared/db/mappers/json'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { requireCan } from '@/shared/org/membership'
import type { PostgrestError } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'

export type RoleMutationResult = { ok: true; roleId?: string } | { ok: false; error: string }

function failure(error: PostgrestError): RoleMutationResult {
  return { ok: false, error: roleErrorMessage(error) ?? messageForCategory(classifyError(error)) }
}

function done(roleId?: string): RoleMutationResult {
  revalidatePath('/', 'layout')
  return roleId === undefined ? { ok: true } : { ok: true, roleId }
}

export async function createRole(formData: FormData): Promise<RoleMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseRoleForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }
  const db = await sessionDb()
  const { data, error } = await db.rpc('create_org_role', {
    p_org_id: r.ctx.membership.orgId,
    p_name: parsed.name,
    p_description: parsed.description ?? '',
    p_permissions: toJsonValue(parsed.permissions),
  })
  if (error) return failure(error)
  return done(data)
}

export async function updateRole(roleId: string, formData: FormData): Promise<RoleMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const parsed = parseRoleForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }
  const db = await sessionDb()
  const { error } = await db.rpc('update_org_role', {
    p_org_id: r.ctx.membership.orgId,
    p_role_id: roleId,
    p_name: parsed.name,
    p_description: parsed.description ?? '',
    p_permissions: toJsonValue(parsed.permissions),
  })
  if (error) return failure(error)
  return done()
}

export async function duplicateRole(roleId: string): Promise<RoleMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const db = await sessionDb()
  const { data, error } = await db.rpc('duplicate_org_role', {
    p_org_id: r.ctx.membership.orgId,
    p_role_id: roleId,
  })
  if (error) return failure(error)
  return done(data)
}

export async function restoreRole(roleId: string): Promise<RoleMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const db = await sessionDb()
  const { error } = await db.rpc('restore_org_role', {
    p_org_id: r.ctx.membership.orgId,
    p_role_id: roleId,
  })
  if (error) return failure(error)
  return done()
}

export async function deleteRole(roleId: string): Promise<RoleMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const db = await sessionDb()
  const { error } = await db.rpc('delete_org_role', {
    p_org_id: r.ctx.membership.orgId,
    p_role_id: roleId,
  })
  if (error) return failure(error)
  return done()
}
