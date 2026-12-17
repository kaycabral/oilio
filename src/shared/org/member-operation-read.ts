import {
  deriveOperationalStatus,
  isOperational,
  resolveSubjectName,
  type MemberOperation,
  type MemberOperationPii,
  type MemberServiceCommission,
  type Membership,
  type OperationalStatus,
  type StoredMemberOperation,
  type User,
} from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { toJsonOrNull } from '@/shared/db/mappers/json'
import {
  memberOperationFromRow,
  memberOperationTaxIdentityFromRow,
} from '@/shared/db/mappers/member-operation'
import { memberServiceCommissionFromRow } from '@/shared/db/mappers/member-service-commission'
import { must, uniqueIds } from '@/shared/db/query'
import { getUsersByIds } from '@/shared/db/users'
import {
  listActiveOrgMemberships,
  listBookableMemberUserIds,
  operatesFrontDesk,
} from '@/shared/org/membership'

export type { MemberOperationPii, StoredMemberOperation } from '@/domain'

function emptyEnrichment(
  p: StoredMemberOperation,
  pii: MemberOperationPii | undefined,
): MemberOperation {
  return {
    ...p,
    name: '(profissional sem dados)',
    mobile: '',
    email: null,
    taxIdentity: pii?.taxIdentity ?? null,
    operationalStatus: deriveOperationalStatus({
      inviteAccepted: true,
      mobile: '',
      unitIds: p.unitIds,
      catalogServiceIds: p.catalogServiceIds,
    }),
  }
}

function mergeIdentity(
  p: StoredMemberOperation,
  user: User | undefined,
  pii: MemberOperationPii | undefined,
): MemberOperation {
  if (!user) return emptyEnrichment(p, pii)
  return {
    ...p,
    name: resolveSubjectName(p.userId, user, 'Profissional') ?? '',
    mobile: user.mobile ?? '',
    email: user.email,
    taxIdentity: pii?.taxIdentity ?? null,
    operationalStatus: deriveOperationalStatus({
      inviteAccepted: true,
      mobile: user.mobile,
      unitIds: p.unitIds,
      catalogServiceIds: p.catalogServiceIds,
    }),
  }
}

async function fetchPiiByIds(
  orgId: string,
  ids: readonly string[],
): Promise<Map<string, MemberOperationPii>> {
  const unique = uniqueIds(ids)
  if (unique.length === 0) return new Map()
  const db = await sessionDb()
  const rows = must(
    await db
      .from('member_operations')
      .select('id, tax_identity')
      .eq('org_id', orgId)
      .in('id', unique),
  )
  return new Map(
    rows.map((r) => [r.id, { taxIdentity: memberOperationTaxIdentityFromRow(r) }] as const),
  )
}

export async function enrichMemberOperations(
  orgId: string,
  memberOperations: readonly StoredMemberOperation[],
): Promise<MemberOperation[]> {
  if (memberOperations.length === 0) return []
  const [pii, users] = await Promise.all([
    fetchPiiByIds(
      orgId,
      memberOperations.map((p) => p.id),
    ),
    getUsersByIds(memberOperations.map((p) => p.userId)),
  ])
  return memberOperations.map((p) => mergeIdentity(p, users.get(p.userId), pii.get(p.id)))
}

async function readMemberOperations(
  orgId: string,
  filter: { ids?: readonly string[]; userId?: string } = {},
): Promise<StoredMemberOperation[]> {
  const db = await sessionDb()
  let query = db.from('member_operations').select('*').eq('org_id', orgId)
  if (filter.ids) query = query.in('id', [...filter.ids])
  if (filter.userId !== undefined) query = query.eq('user_id', filter.userId)
  const rows = must(await query)
  return rows.map(memberOperationFromRow)
}

async function idsWithUnit(orgId: string, unitId: string): Promise<string[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('member_operation_units')
      .select('member_operation_id')
      .eq('org_id', orgId)
      .eq('unit_id', unitId),
  )
  return rows.map((r) => r.member_operation_id)
}

const byName = (a: MemberOperation, b: MemberOperation): number =>
  a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })

export async function listMemberOperationsForOrg(orgId: string): Promise<MemberOperation[]> {
  const enriched = await enrichMemberOperations(orgId, await readMemberOperations(orgId))
  return enriched.sort(byName)
}

export async function listActiveMemberOperationsForOrg(orgId: string): Promise<MemberOperation[]> {
  const [memberOperations, memberships] = await Promise.all([
    listMemberOperationsForOrg(orgId),
    listActiveOrgMemberships(orgId),
  ])
  const activeUserIds = new Set(memberships.map((m) => m.userId))
  return memberOperations.filter((p) => activeUserIds.has(p.userId))
}

export async function listBookableMemberOperationsForOrg(
  orgId: string,
): Promise<MemberOperation[]> {
  const [memberOperations, bookableMemberUserIds] = await Promise.all([
    listMemberOperationsForOrg(orgId),
    listBookableMemberUserIds(orgId),
  ])
  return memberOperations.filter(
    (p) => isOperational(p.operationalStatus) && bookableMemberUserIds.has(p.userId),
  )
}

export async function listMemberOperationsForServiceInUnit(
  orgId: string,
  serviceId: string,
  unitId: string,
): Promise<MemberOperation[]> {
  const [inUnit, forService, bookableMemberUserIds] = await Promise.all([
    idsWithUnit(orgId, unitId),
    listMemberOperationIdsForService(orgId, serviceId),
    listBookableMemberUserIds(orgId),
  ])
  const catalogServiceIds = new Set(forService)
  const ids = inUnit.filter((id) => catalogServiceIds.has(id))
  if (ids.length === 0) return []
  const enriched = await enrichMemberOperations(orgId, await readMemberOperations(orgId, { ids }))
  return enriched
    .filter((p) => p.operationalStatus === 'operational' && bookableMemberUserIds.has(p.userId))
    .sort(byName)
}

export async function listMemberOperationStatuses(
  orgId: string,
): Promise<{ userId: string; operationalStatus: OperationalStatus }[]> {
  const memberOperations = await listMemberOperationsForOrg(orgId)
  return memberOperations.map((p) => ({
    userId: p.userId,
    operationalStatus: p.operationalStatus,
  }))
}

export async function getMemberOperationById(
  orgId: string,
  memberOperationId: string,
): Promise<MemberOperation | null> {
  const stored = await readMemberOperations(orgId, { ids: [memberOperationId] })
  const [enriched] = await enrichMemberOperations(orgId, stored.slice(0, 1))
  return enriched ?? null
}

export async function getMemberOperationUserId(
  orgId: string,
  memberOperationId: string,
): Promise<string | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('member_operations')
      .select('user_id')
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .maybeSingle(),
  )
  return row?.user_id ?? null
}

export async function getMemberOperationByUserId(
  orgId: string,
  userId: string,
): Promise<MemberOperation | null> {
  const stored = await readMemberOperations(orgId, { userId })
  const [enriched] = await enrichMemberOperations(orgId, stored.slice(0, 1))
  return enriched ?? null
}

/** @remarks
 * The professional a read is narrowed to: `''` for front-desk members (they
 * see the whole unit), otherwise the member's own member operation id, or
 * {@link NO_MEMBER_OPERATION_SCOPE} when they have none.
 */
export async function resolveMemberOperationScope(membership: Membership): Promise<string> {
  if (operatesFrontDesk(membership)) return ''
  const memberOperation = await getMemberOperationByUserId(membership.orgId, membership.userId)
  return memberOperation?.id ?? NO_MEMBER_OPERATION_SCOPE
}

export const NO_MEMBER_OPERATION_SCOPE = '__no_member_operation__'

/** @remarks Sets the professional's tax identity (`member_operations.tax_identity`). */
export async function writeMemberOperationPii(
  orgId: string,
  memberOperationId: string,
  pii: MemberOperationPii,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('member_operations')
      .update({ tax_identity: toJsonOrNull(pii.taxIdentity) })
      .eq('org_id', orgId)
      .eq('id', memberOperationId),
  )
}

/** @remarks Erases the professional's tax identity in place (LGPD). */
export async function deleteMemberOperationPii(
  orgId: string,
  memberOperationId: string,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('member_operations')
      .update({ tax_identity: null })
      .eq('org_id', orgId)
      .eq('id', memberOperationId),
  )
}

export async function countMemberOperationsWithUnit(
  orgId: string,
  unitId: string,
): Promise<number> {
  return (await idsWithUnit(orgId, unitId)).length
}

export async function hasOperationalMemberOperationInUnit(
  orgId: string,
  unitId: string,
): Promise<boolean> {
  const ids = await idsWithUnit(orgId, unitId)
  if (ids.length === 0) return false
  const stored = (await readMemberOperations(orgId, { ids })).filter(
    (p) => p.catalogServiceIds.length > 0,
  )
  if (stored.length === 0) return false
  const enriched = await enrichMemberOperations(orgId, stored)
  return enriched.some((p) => p.operationalStatus === 'operational')
}

export async function listMemberOperationIdsForService(
  orgId: string,
  serviceId: string,
): Promise<string[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('member_operation_services')
      .select('member_operation_id')
      .eq('org_id', orgId)
      .eq('service_id', serviceId),
  )
  return rows.map((r) => r.member_operation_id)
}

/** @remarks Each professional's own commission per service (#158); empty for who cannot manage the team or charge. */
export async function listMemberServiceCommissions(
  orgId: string,
): Promise<MemberServiceCommission[]> {
  const db = await sessionDb()
  const [rules, operations] = await Promise.all([
    db
      .from('member_service_commissions')
      .select('member_operation_id, service_id, commission')
      .eq('org_id', orgId),
    db.from('member_operations').select('id, user_id').eq('org_id', orgId),
  ])
  const userIdByOperation = new Map(must(operations).map((o) => [o.id, o.user_id]))
  return must(rules).flatMap((row) => {
    const userId = userIdByOperation.get(row.member_operation_id)
    return userId ? [memberServiceCommissionFromRow(row, userId)] : []
  })
}
