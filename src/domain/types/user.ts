import { z } from 'zod'

import { TaxIdentity } from './tax'

const userCommonFields = {
  uid: z.string(),
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  emailVerified: z.boolean(),
  currentOrgId: z.string().nullable(),
  taxIdentity: TaxIdentity.nullable(),
  bio: z.string().nullable(),
  specialties: z.array(z.string()).nullable(),
  claimedAt: z.string().nullable(),
  termsAcceptedAt: z.string().nullable(),
  termsVersion: z.string().nullable(),
  privacyAcceptedAt: z.string().nullable(),
  privacyVersion: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
}

const UserIncomplete = z.object({
  ...userCommonFields,
  anonymizedAt: z.null(),
  completionCompleted: z.literal(false),
  mobile: z.string().nullable(),
  birthDate: z.string().nullable(),
})

const UserComplete = z.object({
  ...userCommonFields,
  anonymizedAt: z.null(),
  completionCompleted: z.literal(true),
  mobile: z.string().nullable(),
  birthDate: z.string().nullable(),
})

const UserAnonymized = z.object({
  ...userCommonFields,
  anonymizedAt: z.string(),
  completionCompleted: z.boolean(),
  mobile: z.null(),
  birthDate: z.null(),
})

export const User = z.union([UserIncomplete, UserComplete, UserAnonymized])
export type User = z.infer<typeof User>
export type UserComplete = z.infer<typeof UserComplete>
export type UserIncomplete = z.infer<typeof UserIncomplete>
export type UserAnonymized = z.infer<typeof UserAnonymized>
