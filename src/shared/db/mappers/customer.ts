import { StoredCustomer } from '@/domain/types/customer'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull, toJsonOrNull } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeStoredCustomer = Schema.decodeUnknownSync(StoredCustomer)

export function customerFromRow(row: Tables<'customers'>): StoredCustomer {
  return decodeStoredCustomer({
    id: row.id,
    orgId: row.org_id,
    userId: row.user_id,
    archivedAt: isoOrNull(row.archived_at),
    deactivatedAt: isoOrNull(row.deactivated_at),
    acquisition: row.acquisition ?? null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function customerToRow(customer: StoredCustomer): TablesInsert<'customers'> {
  return {
    org_id: customer.orgId,
    id: customer.id,
    user_id: customer.userId,
    archived_at: customer.archivedAt ?? null,
    deactivated_at: customer.deactivatedAt ?? null,
    acquisition: toJsonOrNull(customer.acquisition),
    created_at: customer.createdAt,
    updated_at: customer.updatedAt,
  }
}
