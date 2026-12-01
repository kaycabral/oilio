import { type Invite, StoredInvite } from '@/domain/types/invite'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeStoredInvite = Schema.decodeUnknownSync(StoredInvite)

export function storedInviteFromRow(row: Tables<'invites'>): StoredInvite {
  return decodeStoredInvite({
    id: row.id,
    orgId: row.org_id,
    role: row.role,
    tokenHash: row.token_hash,
    expiresAt: iso(row.expires_at),
    status: row.status,
    invitedBy: row.invited_by,
    acceptedByUid: row.accepted_by_uid,
    acceptedAt: isoOrNull(row.accepted_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function inviteFromRow(row: Tables<'invites'>): Invite {
  return { ...storedInviteFromRow(row), mobile: row.mobile ?? '' }
}

export function inviteToRow(invite: StoredInvite, mobile: string | null): TablesInsert<'invites'> {
  return {
    org_id: invite.orgId,
    id: invite.id,
    role: invite.role,
    token_hash: invite.tokenHash,
    expires_at: invite.expiresAt,
    status: invite.status,
    invited_by: invite.invitedBy,
    accepted_by_uid: invite.acceptedByUid,
    accepted_at: invite.acceptedAt,
    mobile,
    created_at: invite.createdAt,
    updated_at: invite.updatedAt,
  }
}
