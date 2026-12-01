import 'server-only'

import { normalizeOrgBranding, Vertical, type Org } from '@/domain'
import { anonDb } from '@/shared/db/client'
import { must, uniqueIds } from '@/shared/db/query'
import { Schema } from 'effect'

const PUBLIC_ORG_COLUMNS = 'org_id, name, slug, vertical, website, branding'

const decodeVertical = Schema.decodeUnknownSync(Vertical)

/** @remarks
 * The public org profile (self-booking page): the `orgs` columns granted to
 * `anon`, read with the anonymous client so it is the same for every visitor.
 */
export type PublicOrg = Pick<Org, 'id' | 'name' | 'slug' | 'vertical' | 'website' | 'branding'>

type PublicOrgRow = {
  org_id: string
  name: string
  slug: string
  vertical: string
  website: string | null
  branding: unknown
}

export function publicOrgFromRow(row: PublicOrgRow): PublicOrg {
  return {
    id: row.org_id,
    name: row.name,
    slug: row.slug,
    vertical: decodeVertical(row.vertical),
    website: row.website,
    branding: normalizeOrgBranding(row.branding),
  }
}

export async function getPublicOrgBySlug(slug: string): Promise<PublicOrg | null> {
  const db = await anonDb()
  const row = must(
    await db.from('orgs').select(PUBLIC_ORG_COLUMNS).eq('slug', slug).limit(1).maybeSingle(),
  )
  return row ? publicOrgFromRow(row) : null
}

export async function listAllOrgIds(): Promise<string[]> {
  const db = await anonDb()
  const rows = must(await db.from('orgs').select('org_id'))
  return rows.map((r) => r.org_id)
}

export async function getPublicOrgNamesByIds(
  orgIds: readonly string[],
): Promise<Map<string, string>> {
  const unique = uniqueIds(orgIds)
  if (unique.length === 0) return new Map()
  const db = await anonDb()
  const rows = must(await db.from('orgs').select('org_id, name').in('org_id', unique))
  return new Map(rows.map((r) => [r.org_id, r.name] as const))
}
