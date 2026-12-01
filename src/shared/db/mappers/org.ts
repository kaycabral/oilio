import { normalizeOrgBranding, type Org, StoredOrg } from '@/domain/types/org'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, toJsonValue } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeStoredOrg = Schema.decodeUnknownSync(StoredOrg)

export function storedOrgFromRow(row: Tables<'orgs'>): StoredOrg {
  return decodeStoredOrg({
    id: row.id,
    name: row.name,
    slug: row.slug,
    vertical: row.vertical,
    ...(row.website === null ? {} : { website: row.website }),
    ownerUserId: row.owner_user_id,
    branding: row.branding,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function orgFromRow(row: Tables<'orgs'>): Org {
  const stored = storedOrgFromRow(row)
  return { ...stored, branding: normalizeOrgBranding(stored.branding) }
}

export function orgToRow(org: StoredOrg): TablesInsert<'orgs'> {
  return {
    org_id: org.id,
    id: org.id,
    name: org.name,
    slug: org.slug,
    vertical: org.vertical,
    website: org.website ?? null,
    owner_user_id: org.ownerUserId,
    branding: toJsonValue(org.branding),
    created_at: org.createdAt,
    updated_at: org.updatedAt,
  }
}
