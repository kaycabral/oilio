import type { Invite, InvitePii, StoredInvite } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { inviteFromRow } from '@/shared/db/mappers/invite'
import { must } from '@/shared/db/query'

export type { InvitePii, StoredInvite } from '@/domain'

export async function listInvitesForOrg(orgId: string): Promise<Invite[]> {
  const db = await sessionDb()
  const rows = must(await db.from('invites').select('*').eq('org_id', orgId))
  return rows.map(inviteFromRow)
}

export type TeamInviteRow = { invite: Invite; inviteeName: string | null; roleId?: string | null }

export async function listPendingTeamInvites(
  orgId: string,
  unitId: string | null,
): Promise<TeamInviteRow[]> {
  const db = await sessionDb()
  let query = db.from('invites').select('*').eq('org_id', orgId).eq('status', 'pending')
  if (unitId) query = query.or(`unit_id.eq.${unitId},unit_id.is.null`)
  const rows = must(await query.order('created_at', { ascending: false }))
  return rows.map((row) => ({
    invite: inviteFromRow(row),
    inviteeName: row.invitee_name,
    roleId: row.role_id,
  }))
}

export async function getPendingInviteRow(
  orgId: string,
  inviteId: string,
): Promise<(TeamInviteRow & { unitId: string | null }) | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('invites')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', inviteId)
      .eq('status', 'pending')
      .maybeSingle(),
  )
  return row
    ? {
        invite: inviteFromRow(row),
        inviteeName: row.invitee_name,
        unitId: row.unit_id,
        roleId: row.role_id,
      }
    : null
}

export async function getInviteById(orgId: string, inviteId: string): Promise<Invite | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('invites').select('*').eq('org_id', orgId).eq('id', inviteId).maybeSingle(),
  )
  return row ? inviteFromRow(row) : null
}

export async function listInvitesByStatus(
  orgId: string,
  status: StoredInvite['status'],
): Promise<Invite[]> {
  const db = await sessionDb()
  const rows = must(await db.from('invites').select('*').eq('org_id', orgId).eq('status', status))
  return rows.map(inviteFromRow)
}

/** @remarks Sets the invite's delivery WhatsApp (`invites.mobile`). */
export async function writeInvitePii(
  orgId: string,
  inviteId: string,
  pii: InvitePii,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db.from('invites').update({ mobile: pii.mobile }).eq('org_id', orgId).eq('id', inviteId),
  )
}

/** @remarks Erases the invite's WhatsApp in place (LGPD). */
export async function deleteInvitePii(orgId: string, inviteId: string): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('invites')
      .update({ mobile: null, invitee_name: null })
      .eq('org_id', orgId)
      .eq('id', inviteId),
  )
}
