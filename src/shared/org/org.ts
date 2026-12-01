import { DEFAULT_UNIT_TIMEZONE, type Org } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { orgFromRow } from '@/shared/db/mappers/org'
import { getPublicOrgBySlug, type PublicOrg } from '@/shared/db/public-org'
import { must } from '@/shared/db/query'
import { listUnitsForOrg } from '@/shared/org/unit-read'
import 'server-only'

export type { PublicOrg } from '@/shared/db/public-org'

export async function getOrg(orgId: string): Promise<Org | null> {
  const db = await sessionDb()
  const row = must(await db.from('orgs').select('*').eq('org_id', orgId).maybeSingle())
  return row ? orgFromRow(row) : null
}

/** @remarks The public profile of an org (self-booking), readable by anyone. */
export async function getOrgBySlug(slug: string): Promise<PublicOrg | null> {
  return getPublicOrgBySlug(slug)
}

export async function getOrgRepresentativeTimezone(orgId: string): Promise<string> {
  const units = await listUnitsForOrg(orgId)
  return units[0]?.timezone ?? DEFAULT_UNIT_TIMEZONE
}
