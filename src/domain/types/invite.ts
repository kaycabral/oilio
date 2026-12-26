import { z } from 'zod'

import { AccessKind, InviteStatus } from './enums'

const InviteFields = z.object({
  id: z.string(),
  orgId: z.string(),
  mobile: z.string(),
  accessKind: AccessKind,
  tokenHash: z.string(),
  expiresAt: z.string(),
  status: InviteStatus,
  invitedBy: z.string(),
  acceptedByUid: z.string().nullable(),
  acceptedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

function inviteAcceptanceConsistent(inv: {
  status: InviteStatus
  acceptedByUid: string | null
  acceptedAt: string | null
}): boolean {
  if (inv.status === 'accepted') return inv.acceptedByUid !== null && inv.acceptedAt !== null
  if (inv.status === 'pending') return inv.acceptedByUid === null && inv.acceptedAt === null
  return true
}
const inviteAcceptanceFilter = {
  message: 'acceptedByUid/acceptedAt: presentes sse accepted, ausentes em pending',
}

export const Invite = InviteFields.refine(inviteAcceptanceConsistent, inviteAcceptanceFilter)
export type Invite = z.infer<typeof Invite>

export const StoredInviteFields = InviteFields.omit({ mobile: true })

export const StoredInvite = StoredInviteFields.refine(
  inviteAcceptanceConsistent,
  inviteAcceptanceFilter,
)
export type StoredInvite = z.infer<typeof StoredInvite>

export const InvitePii = InviteFields.pick({ mobile: true })
export type InvitePii = z.infer<typeof InvitePii>

export const INVITE_TTL_MS = 1000 * 60 * 60 * 48
