import type { AccessKind } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { logger } from '@cbrl/log'
import 'server-only'

export type MemberFunnelEventName =
  'member_invite_issued' | 'member_invite_opened' | 'member_invite_accepted'

export type MemberInviteIssuedPayload = {
  readonly orgId: string
  readonly actorId: string
  readonly accessKind: AccessKind
}

export type MemberInviteOpenedPayload = {
  readonly orgId: string
}

export type MemberInviteAcceptedPayload = {
  readonly orgId: string
  readonly memberUid: string
  readonly accessKind: AccessKind
}

type MemberFunnelEventPayload =
  | ({ event: 'member_invite_issued' } & MemberInviteIssuedPayload)
  | ({ event: 'member_invite_opened' } & MemberInviteOpenedPayload)
  | ({ event: 'member_invite_accepted' } & MemberInviteAcceptedPayload)

type FunnelColumns = {
  orgId: string
  actorId: string | null
  memberUid: string | null
  accessKind: string | null
}

function columnsFor(event: MemberFunnelEventPayload): FunnelColumns {
  const base: FunnelColumns = {
    orgId: event.orgId,
    actorId: null,
    memberUid: null,
    accessKind: null,
  }
  switch (event.event) {
    case 'member_invite_issued':
      return { ...base, actorId: event.actorId, accessKind: event.accessKind }
    case 'member_invite_opened':
      return base
    case 'member_invite_accepted':
      return { ...base, memberUid: event.memberUid, accessKind: event.accessKind }
  }
}

export async function emitMemberFunnelEvent(event: MemberFunnelEventPayload): Promise<void> {
  const c = columnsFor(event)
  try {
    const db = await sessionDb()
    const { error } = await db.from('member_funnel_events').insert({
      event: event.event,
      org_id: c.orgId,
      actor_id: c.actorId,
      member_uid: c.memberUid,
      access_kind: c.accessKind,
      ts: new Date().toISOString(),
    })
    if (error) throw error
  } catch (err) {
    logger.error('failed to record member funnel event', {
      scope: 'emitMemberFunnelEvent',
      event: event.event,
      err,
    })
  }
}
