import { StoredMemberOperation } from '@/domain/types/member-operation'
import { membershipDocId } from '@/domain/types/membership'
import { TaxIdentity } from '@/domain/types/tax'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, toJsonOrNull, toJsonValue } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeStoredMemberOperation = Schema.decodeUnknownSync(StoredMemberOperation)
const decodeTaxIdentity = Schema.decodeUnknownSync(Schema.NullOr(TaxIdentity))

export function memberOperationFromRow(row: Tables<'member_operations'>): StoredMemberOperation {
  return decodeStoredMemberOperation({
    id: row.id,
    orgId: row.org_id,
    userId: row.user_id,
    defaultCommission: row.default_commission,
    unitIds: row.unit_ids,
    catalogServiceIds: row.catalog_service_ids,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function memberOperationTaxIdentityFromRow(
  row: Pick<Tables<'member_operations'>, 'tax_identity'>,
): TaxIdentity | null {
  return decodeTaxIdentity(row.tax_identity ?? null)
}

export function memberOperationToRow(
  memberOperation: StoredMemberOperation,
): TablesInsert<'member_operations'> {
  return {
    org_id: memberOperation.orgId,
    id: memberOperation.id,
    user_id: memberOperation.userId,
    member_id: membershipDocId(memberOperation.orgId, memberOperation.userId),
    default_commission: toJsonOrNull(memberOperation.defaultCommission),
    unit_ids: toJsonValue(memberOperation.unitIds),
    catalog_service_ids: toJsonValue(memberOperation.catalogServiceIds),
    created_at: memberOperation.createdAt,
    updated_at: memberOperation.updatedAt,
  }
}

export function memberOperationUnitRows(
  memberOperation: StoredMemberOperation,
): TablesInsert<'member_operation_units'>[] {
  return memberOperation.unitIds.map((unitId) => ({
    org_id: memberOperation.orgId,
    member_operation_id: memberOperation.id,
    unit_id: unitId,
  }))
}

export function memberOperationServiceRows(
  memberOperation: StoredMemberOperation,
): TablesInsert<'member_operation_services'>[] {
  return memberOperation.catalogServiceIds.map((serviceId) => ({
    org_id: memberOperation.orgId,
    member_operation_id: memberOperation.id,
    service_id: serviceId,
  }))
}
