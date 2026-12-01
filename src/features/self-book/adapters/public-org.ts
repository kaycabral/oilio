import {
  isReservedSlug,
  isReservedUnitSlug,
  isValidSlug,
  isValidUnitSlug,
  type PublicCatalogItem,
} from '@/domain'
import {
  listPublicUnitProfessionals,
  listPublicUnits,
  listPublicUnitServices,
  type PublicProfessional,
  type PublicUnit,
} from '@/features/self-book/adapters/public-booking'
import { isUnitPubliclyLive } from '@/features/units/core/publish-readiness'
import { getPublicOrgBySlug, type PublicOrg } from '@/shared/db/public-org'
import 'server-only'

export type PublicOrgSummary = {
  org: PublicOrg
  units: PublicUnit[]
}

export type PublicOrgBundle = PublicOrgSummary

export type PublicUnitBundle = {
  org: PublicOrg
  unit: PublicUnit
  units: PublicUnit[]
  catalogServiceItems: PublicCatalogItem[]
  memberOperation: PublicProfessional | null
}

export async function getPublicOrgSummary(slug: string): Promise<PublicOrgSummary | null> {
  if (!isValidSlug(slug) || isReservedSlug(slug)) return null

  const org = await getPublicOrgBySlug(slug)
  if (!org) return null

  const units = (await listPublicUnits(org.id)).filter(isUnitPubliclyLive)
  if (units.length === 0) return null
  return { org, units }
}

/** @remarks The public org page bundle: present only when at least one unit is live. */
export async function getPublicOrgBundle(slug: string): Promise<PublicOrgBundle | null> {
  return getPublicOrgSummary(slug)
}

export async function getPublicUnitBundle(
  slug: string,
  unitSlug: string,
  opts: { memberOperationId?: string | null } = {},
): Promise<PublicUnitBundle | null> {
  if (!isValidUnitSlug(unitSlug) || isReservedUnitSlug(unitSlug)) return null
  const summary = await getPublicOrgSummary(slug)
  if (!summary) return null
  const { org, units } = summary

  const unit = units.find((u) => u.slug === unitSlug)
  if (!unit) return null

  let catalogServiceItems = await listPublicUnitServices(org.id, unit.id)

  let memberOperation: PublicProfessional | null = null
  if (opts.memberOperationId) {
    const professionals = await listPublicUnitProfessionals(org.id, unit.id)
    memberOperation = professionals.find((p) => p.id === opts.memberOperationId) ?? null
    const proServiceIds = new Set(memberOperation?.catalogServiceIds ?? [])
    catalogServiceItems = catalogServiceItems.filter((s) => proServiceIds.has(s.id))
  }

  return { org, unit, units, catalogServiceItems, memberOperation }
}
