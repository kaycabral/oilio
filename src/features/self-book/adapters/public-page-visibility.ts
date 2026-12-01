import { isUnitPubliclyLive } from '@/domain'
import { listPublicUnits } from '@/features/self-book/adapters/public-booking'
import type { PublicOrgVisibility } from '@/features/self-book/core/public-page-gate'
import { getPublicOrgBySlug } from '@/shared/db/public-org'
import 'server-only'

/** @remarks The org's published units and whether each one is live (address and hours set). */
export async function getPublicOrgVisibility(slug: string): Promise<PublicOrgVisibility> {
  const org = await getPublicOrgBySlug(slug)
  if (!org) return null
  const units = await listPublicUnits(org.id)
  return { units: units.map((unit) => ({ slug: unit.slug, live: isUnitPubliclyLive(unit) })) }
}
