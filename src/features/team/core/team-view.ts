import type { Invite, Membership } from '@/domain'

export type TeamEntry = { kind: 'member'; member: Membership } | { kind: 'invite'; invite: Invite }
