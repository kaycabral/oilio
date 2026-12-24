import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import 'server-only'

export const ORG_FEATURES = ['inbound_nfe'] as const
export type OrgFeature = (typeof ORG_FEATURES)[number]

function isOrgFeature(value: string): value is OrgFeature {
  return ORG_FEATURES.some((feature) => feature === value)
}

/** @remarks Features turned on for the org (table org_features, written only by the service role). */
export async function listOrgFeatures(orgId: string): Promise<OrgFeature[]> {
  const db = await sessionDb()
  const rows = must(await db.from('org_features').select('feature').eq('org_id', orgId))
  return rows.map((row) => row.feature).filter(isOrgFeature)
}

export async function hasOrgFeature(orgId: string, feature: OrgFeature): Promise<boolean> {
  return (await listOrgFeatures(orgId)).includes(feature)
}
