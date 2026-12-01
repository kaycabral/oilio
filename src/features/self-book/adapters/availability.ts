import {
  type AllowedTimeScope,
  type AvailabilitySlot,
  computeAvailabilityForDay,
  getBlockSegmentsForDay,
  getOrgDayBoundsUtc,
  getTodayInOrgTz,
  isInstantWithinTimeScope,
  isReservedUnitSlug,
  isUnitBookable,
  isValidUnitSlug,
  type PublicCatalogItem,
  unitBusinessHours,
  unitSlotMinutes,
} from '@/domain'
import {
  bookableProfessional,
  bookableService,
  listPublicBlocks,
  listPublicBusy,
  listPublicUnitProfessionals,
  listPublicUnitServices,
  type PublicUnit,
} from '@/features/self-book/adapters/public-booking'
import { getPublicOrgSummary } from '@/features/self-book/adapters/public-org'
import type { PublicOrg } from '@/shared/db/public-org'
import 'server-only'

export type PublicAvailability = {
  org: PublicOrg
  unit: PublicUnit
  service: PublicCatalogItem
  date: string
  slots: AvailabilitySlot[]
  memberOperations: Array<{ id: string; name: string }>
}

export async function getPublicAvailability(
  slug: string,
  unitSlug: string,
  opts: {
    serviceId: string
    date: string
    memberOperationId?: string | null
    timeScope?: AllowedTimeScope | null
  },
): Promise<PublicAvailability | null> {
  if (!isValidUnitSlug(unitSlug) || isReservedUnitSlug(unitSlug)) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.date)) return null

  const summary = await getPublicOrgSummary(slug)
  if (!summary) return null
  const { org } = summary
  const unit = summary.units.find((u) => u.slug === unitSlug)
  if (!unit || !isUnitBookable(unit)) return null

  const [services, professionals] = await Promise.all([
    listPublicUnitServices(org.id, unit.id),
    listPublicUnitProfessionals(org.id, unit.id),
  ])
  const service = services.find((s) => s.id === opts.serviceId)
  if (!service) return null

  const candidates = professionals.filter(
    (p) =>
      p.catalogServiceIds.includes(service.id) &&
      (!opts.memberOperationId || p.id === opts.memberOperationId),
  )
  if (candidates.length === 0) {
    return { org, unit, service, date: opts.date, slots: [], memberOperations: [] }
  }

  const timezone = unit.timezone
  const { startUtc, endUtc } = getOrgDayBoundsUtc(opts.date, timezone)
  const [appointments, blocks] = await Promise.all([
    listPublicBusy(org.id, unit.id, { startUtc, endUtc }),
    listPublicBlocks(org.id, unit.id),
  ])

  const rawSlots = computeAvailabilityForDay({
    service: bookableService(org.id, unit.id, service),
    unitId: unit.id,
    memberOperations: candidates.map((p) => bookableProfessional(org.id, unit.id, p)),
    unitBusinessHours: unitBusinessHours(unit.agenda),
    appointments,
    blockSegments: getBlockSegmentsForDay(blocks, opts.date, timezone),
    date: opts.date,
    slotMinutes: unitSlotMinutes(unit.agenda),
    timezone,
  })

  const timeScope = opts.timeScope ?? null
  const today = getTodayInOrgTz(timezone)
  const slots =
    timeScope === null
      ? rawSlots
      : rawSlots.filter((s) => isInstantWithinTimeScope(timeScope, s.startAt, timezone, today))

  return {
    org,
    unit,
    service,
    date: opts.date,
    slots,
    memberOperations: candidates.map((p) => ({ id: p.id, name: p.name })),
  }
}
