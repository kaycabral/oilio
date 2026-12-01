import 'server-only'

import { Role } from '@/domain'
import { anonDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { Schema } from 'effect'

const decodeRole = Schema.decodeUnknownSync(Role)

export type InvitePreview =
  | { status: 'pending'; role: Role; orgName: string | null }
  | { status: 'not_found' }
  | { status: 'invalid_token' }
  | { status: 'used' }
  | { status: 'expired' }

/** @remarks
 * What an invite link shows (`invite_preview`), readable before signing in;
 * the database reveals the invite only when the token matches its hash.
 */
export async function getInvitePreview(
  orgId: string,
  inviteId: string,
  token: string,
): Promise<InvitePreview> {
  const db = await anonDb()
  const rows = must(
    await db.rpc('invite_preview', { p_org_id: orgId, p_invite_id: inviteId, p_token: token }),
  )
  const row = rows[0]
  if (!row) return { status: 'not_found' }
  switch (row.outcome) {
    case 'pending':
      return { status: 'pending', role: decodeRole(row.role), orgName: row.org_name }
    case 'invalid_token':
    case 'used':
    case 'expired':
      return { status: row.outcome }
    default:
      return { status: 'not_found' }
  }
}
