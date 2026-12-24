import { z } from 'zod'

import { Vertical } from './enums'

export const OrgBranding = z.object({
  logoUrl: z.string().nullable(),
  receiptLogoUrl: z.string().nullable().default(null),
  bannerUrl: z.string().nullable(),
  description: z.string().nullable(),
})
export type OrgBranding = z.infer<typeof OrgBranding>

export const ORG_DESCRIPTION_MAX = 280
export const DEFAULT_ORG_BRANDING: OrgBranding = {
  logoUrl: null,
  receiptLogoUrl: null,
  bannerUrl: null,
  description: null,
}

export function isValidPublicHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false
  try {
    const u = new URL(value)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function normalizeOrgBranding(raw: unknown): OrgBranding {
  if (!isRecord(raw)) return { ...DEFAULT_ORG_BRANDING }
  const r = raw
  const description =
    typeof r.description === 'string' && r.description.trim().length > 0
      ? r.description.trim().slice(0, ORG_DESCRIPTION_MAX)
      : null
  return {
    logoUrl: isValidPublicHttpUrl(r.logoUrl) ? r.logoUrl : null,
    receiptLogoUrl: isValidPublicHttpUrl(r.receiptLogoUrl) ? r.receiptLogoUrl : null,
    bannerUrl: isValidPublicHttpUrl(r.bannerUrl) ? r.bannerUrl : null,
    description,
  }
}

export const Org = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  vertical: Vertical,
  website: z.string().nullable().optional(),
  ownerUserId: z.string(),
  branding: OrgBranding,
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Org = z.infer<typeof Org>

export const StoredOrg = Org
export type StoredOrg = z.infer<typeof StoredOrg>
