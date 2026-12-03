import 'server-only'

import { OrgRole } from '@/features/roles/core/org-role'
import { sessionDb } from '@/shared/db/client'
import type { Tables } from '@/shared/db/database.types'
import { must } from '@/shared/db/query'

export function orgRoleFromRow(row: Tables<'org_roles'>): OrgRole {
  return OrgRole.parse({
    id: row.id,
    name: row.name,
    description: row.description,
    baseKey: row.base_key,
    permissions: row.permissions,
  })
}

const ROLE_ORDER: Record<string, number> = { manager: 0, receptionist: 1, member_operator: 2 }

export async function listOrgRoles(orgId: string): Promise<OrgRole[]> {
  const db = await sessionDb()
  const rows = must(await db.from('org_roles').select('*').eq('org_id', orgId))
  return rows
    .map(orgRoleFromRow)
    .sort(
      (a, b) =>
        (ROLE_ORDER[a.baseKey ?? ''] ?? 3) - (ROLE_ORDER[b.baseKey ?? ''] ?? 3) ||
        a.name.localeCompare(b.name, 'pt-BR'),
    )
}

export async function getOrgRole(orgId: string, roleId: string): Promise<OrgRole | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('org_roles').select('*').eq('org_id', orgId).eq('id', roleId).maybeSingle(),
  )
  return row ? orgRoleFromRow(row) : null
}

export async function listRoleIdsByUserId(orgId: string): Promise<Record<string, string>> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('memberships')
      .select('user_id, role_id')
      .eq('org_id', orgId)
      .not('role_id', 'is', null),
  )
  const out: Record<string, string> = {}
  for (const row of rows) if (row.role_id) out[row.user_id] = row.role_id
  return out
}
