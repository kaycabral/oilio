import {
  Address,
  AgendaBlock,
  Appointment,
  CatalogServiceItem,
  MemberOperation,
  UnitAgendaConfig,
  type PublicCatalogItem,
} from '@/domain'
import { anonDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import 'server-only'

/** @remarks
 * What the public self-booking page knows about a unit: the columns granted
 * to `anon` plus the published WhatsApp (`public_unit_contact`).
 */
export type PublicUnit = {
  id: string
  orgId: string
  name: string
  slug: string
  timezone: string
  address: Address
  agenda: UnitAgendaConfig
  mobile: string | null
}

export type PublicProfessional = { id: string; name: string; catalogServiceIds: string[] }

const decodeAddress = (value: unknown) => Address.parse(value)
const decodeAgenda = (value: unknown) => UnitAgendaConfig.parse(value)
const decodeService = (value: unknown) => CatalogServiceItem.parse(value)
const decodeMemberOperation = (value: unknown) => MemberOperation.parse(value)
const decodeAppointment = (value: unknown) => Appointment.parse(value)
const decodeBlock = (value: unknown) => AgendaBlock.safeParse(value)

const PUBLIC_UNIT_COLUMNS = 'org_id, id, name, slug, timezone, address, agenda'

/** @remarks The published units of an org (RLS shows `anon` only those), contact included. */
export async function listPublicUnits(orgId: string): Promise<PublicUnit[]> {
  const db = await anonDb()
  const rows = must(
    await db.from('units').select(PUBLIC_UNIT_COLUMNS).eq('org_id', orgId).order('name'),
  )
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      orgId: row.org_id,
      name: row.name,
      slug: row.slug,
      timezone: row.timezone,
      address: decodeAddress(row.address),
      agenda: decodeAgenda(row.agenda),
      mobile: must(await db.rpc('public_unit_contact', { p_org_id: orgId, p_unit_id: row.id })),
    })),
  )
}

export async function listPublicUnitServices(
  orgId: string,
  unitId: string,
): Promise<PublicCatalogItem[]> {
  const db = await anonDb()
  const rows = must(await db.rpc('public_unit_services', { p_org_id: orgId, p_unit_id: unitId }))
  return rows.map((row) => ({
    id: row.id,
    kind: 'service',
    name: row.name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    requiredResources: row.required_resources,
    priceCents: row.price_cents,
    startingPrice: row.starting_price,
    durationMinutes: row.duration_minutes,
  }))
}

export async function listPublicUnitProfessionals(
  orgId: string,
  unitId: string,
): Promise<PublicProfessional[]> {
  const db = await anonDb()
  const rows = must(
    await db.rpc('public_unit_professionals', { p_org_id: orgId, p_unit_id: unitId }),
  )
  return rows.map((row) => ({ id: row.id, name: row.name, catalogServiceIds: row.service_ids }))
}

function publicPriceVisibility(item: PublicCatalogItem): CatalogServiceItem['priceVisibility'] {
  if (item.priceCents === null) return 'on_request'
  return item.startingPrice === true ? 'starting_at' : 'visible'
}

/** @remarks
 * A published service as the availability engine takes it: of `unitId`, with the price only as far as it is public.
 */
export function bookableService(
  orgId: string,
  unitId: string,
  item: PublicCatalogItem,
): CatalogServiceItem {
  return decodeService({
    id: item.id,
    orgId,
    kind: 'service',
    name: item.name,
    categoryId: item.categoryId,
    priceCents: item.priceCents ?? 0,
    commission: null,
    unitId,
    publicVisible: true,
    priceVisibility: publicPriceVisibility(item),
    active: true,
    archivedAt: null,
    createdAt: '',
    updatedAt: '',
    durationMinutes: item.durationMinutes ?? 0,
    requiredResources: item.requiredResources,
  })
}

/** @remarks A bookable professional as the availability engine takes it (operational by construction). */
export function bookableProfessional(
  orgId: string,
  unitId: string,
  pro: PublicProfessional,
): MemberOperation {
  return decodeMemberOperation({
    id: pro.id,
    orgId,
    userId: '',
    name: pro.name,
    mobile: '',
    email: null,
    taxIdentity: null,
    operationalStatus: 'operational',
    defaultCommission: null,
    unitIds: [unitId],
    catalogServiceIds: pro.catalogServiceIds,
    createdAt: '',
    updatedAt: '',
  })
}

/** @remarks
 * The busy times of the unit's professionals in `[startUtc, endUtc]`, as
 * appointments carrying only what overlap checks read (who and when).
 */
export async function listPublicBusy(
  orgId: string,
  unitId: string,
  range: { startUtc: string; endUtc: string },
): Promise<Appointment[]> {
  const db = await anonDb()
  const rows = must(
    await db.rpc('public_unit_busy', {
      p_org_id: orgId,
      p_unit_id: unitId,
      p_from: range.startUtc,
      p_to: range.endUtc,
    }),
  )
  return rows.map((row, index) =>
    decodeAppointment({
      id: `busy-${index}`,
      orgId,
      unitId,
      memberOperationId: row.member_operation_id,
      customerId: 'busy',
      serviceId: 'busy',
      startAt: new Date(row.start_at).toISOString(),
      endAt: new Date(row.end_at).toISOString(),
      status: 'scheduled',
      servicePriceCentsSnapshot: 0,
      serviceDurationMinutesSnapshot: 0,
      commissionSnapshot: null,
      cancellationPolicySnapshot: null,
      customerUserId: 'busy',
      memberOperatorUserId: null,
      attribution: null,
      createdAt: '',
      updatedAt: '',
    }),
  )
}

/** @remarks The agenda blocks of a published unit, without their reason. */
export async function listPublicBlocks(orgId: string, unitId: string): Promise<AgendaBlock[]> {
  const db = await anonDb()
  const rows = must(await db.rpc('public_unit_blocks', { p_org_id: orgId, p_unit_id: unitId }))
  return rows.flatMap((row) => {
    const decoded = decodeBlock({
      id: row.id,
      orgId,
      unitId,
      memberOperationId: row.member_operation_id,
      kind: row.kind,
      reason: '',
      weekday: row.weekday,
      open: row.open,
      close: row.close,
      startAt: row.start_at,
      endAt: row.end_at,
      createdAt: '',
      updatedAt: '',
    })
    return decoded.success ? [decoded.data] : []
  })
}
