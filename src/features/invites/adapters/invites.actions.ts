'use server'

import { AccessKind, canManageOrg } from '@/domain'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { emitMemberFunnelEvent } from '@/shared/product/member-funnel-events'
import { redirect } from 'next/navigation'

export type AcceptInviteResult = { ok: true; orgId: string } | { ok: false; error: string }

const decodeAccessKind = (value: unknown) => AccessKind.parse(value)

const REFUSALS: Record<string, string> = {
  not_found: 'Invite not found',
  used: 'Invite already used',
  expired: 'Invite expired',
  invalid_token: 'Invalid invite token',
}

/** @remarks
 * Accepts the invite through `accept_invite`, which validates the token hash
 * and expiry, creates the membership (and the professional's member
 * operation), consumes the invite and sets the current org in one transaction.
 */
export async function acceptInvite(formData: FormData): Promise<AcceptInviteResult> {
  const inviteId = formString(formData, 'inviteId')
  const token = formString(formData, 'token')
  const orgId = formString(formData, 'orgId')
  if (!inviteId || !token || !orgId) {
    return { ok: false, error: 'Missing invite parameters' }
  }

  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Sign in first' }
  if (!session.emailVerified) return { ok: false, error: 'Email not verified' }

  const db = await sessionDb()
  const { data, error } = await db.rpc('accept_invite', {
    p_org_id: orgId,
    p_invite_id: inviteId,
    p_token: token,
  })
  if (error) return { ok: false, error: messageForCategory(classifyError(error)) }
  const result = data[0]
  if (!result) return { ok: false, error: REFUSALS.not_found ?? 'Invite not found' }
  if (result.outcome !== 'accepted') {
    return { ok: false, error: REFUSALS[result.outcome] ?? 'Invite not found' }
  }

  const accessKind = decodeAccessKind(result.access_kind)
  await emitMemberFunnelEvent({
    event: 'member_invite_accepted',
    orgId,
    memberUid: session.uid,
    accessKind,
  })
  redirect(canManageOrg(accessKind) ? '/dashboard' : '/agenda')
}
