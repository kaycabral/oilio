import 'server-only'

import { LEGAL_VERSION } from '@/components/legal/paths'
import type { User } from '@/domain'
import type { TablesUpdate } from '@/shared/db/database.types'
import { getUserById, patchUser, putUser } from '@/shared/db/users'
import type { SessionUser } from './session-user'

export async function upsertUser(session: SessionUser): Promise<void> {
  const now = new Date().toISOString()
  const existing = await getUserById(session.uid)
  if (!existing) {
    const initial: User = {
      uid: session.uid,
      email: session.email,
      displayName: session.displayName,
      avatarUrl: session.picture,
      emailVerified: session.emailVerified,
      currentOrgId: null,
      mobile: null,
      birthDate: null,
      taxIdentity: null,
      bio: null,
      specialties: null,
      completionCompleted: false,
      claimedAt: now,
      termsAcceptedAt: now,
      termsVersion: LEGAL_VERSION,
      privacyAcceptedAt: now,
      privacyVersion: LEGAL_VERSION,
      anonymizedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    await putUser(initial)
    return
  }
  if (existing.anonymizedAt) return
  const patch: TablesUpdate<'users'> = { email_verified: session.emailVerified }
  if (session.email !== null) patch.email = session.email
  if (session.displayName !== null) patch.display_name = session.displayName
  if (session.picture !== null) patch.avatar_url = session.picture
  await patchUser(session.uid, patch, now)
}
