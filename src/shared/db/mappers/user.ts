import { User } from '@/domain/types/user'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull, toJsonOrNull } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeUser = Schema.decodeUnknownSync(User)

export function userFromRow(row: Tables<'users'>): User {
  return decodeUser({
    uid: row.uid,
    email: row.email,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    emailVerified: row.email_verified,
    currentOrgId: row.current_org_id,
    mobile: row.mobile,
    birthDate: row.birth_date,
    bio: row.bio,
    specialties: row.specialties ?? null,
    taxIdentity: row.tax_identity ?? null,
    completionCompleted: row.completion_completed,
    claimedAt: isoOrNull(row.claimed_at),
    termsAcceptedAt: isoOrNull(row.terms_accepted_at),
    termsVersion: row.terms_version,
    privacyAcceptedAt: isoOrNull(row.privacy_accepted_at),
    privacyVersion: row.privacy_version,
    anonymizedAt: isoOrNull(row.anonymized_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function userToRow(user: User): TablesInsert<'users'> {
  return {
    uid: user.uid,
    email: user.email,
    display_name: user.displayName,
    avatar_url: user.avatarUrl,
    email_verified: user.emailVerified,
    current_org_id: user.currentOrgId,
    mobile: user.mobile,
    birth_date: user.birthDate,
    bio: user.bio,
    completion_completed: user.completionCompleted,
    claimed_at: user.claimedAt,
    terms_accepted_at: user.termsAcceptedAt,
    terms_version: user.termsVersion,
    privacy_accepted_at: user.privacyAcceptedAt,
    privacy_version: user.privacyVersion,
    anonymized_at: user.anonymizedAt,
    tax_identity: toJsonOrNull(user.taxIdentity),
    specialties: toJsonOrNull(user.specialties),
    created_at: user.createdAt,
    updated_at: user.updatedAt,
  }
}
