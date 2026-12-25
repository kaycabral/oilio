import {
  resolveSubjectAvatar,
  resolveSubjectName,
  type Customer,
  type StoredCustomer,
  type User,
} from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { customerFromRow } from '@/shared/db/mappers/customer'
import { must, readAllPages } from '@/shared/db/query'
import { getUsersByIds } from '@/shared/db/users'

function isBlockedCustomer(c: StoredCustomer): boolean {
  return c.archivedAt !== null && c.archivedAt !== undefined
}

function emptyEnrichment(c: StoredCustomer): Customer {
  return {
    ...c,
    name: '(usuário não encontrado)',
    mobile: '',
    birthDate: null,
    avatarUrl: null,
    hasAccount: false,
    archivedAt: c.archivedAt ?? null,
    deactivatedAt: c.deactivatedAt ?? null,
  }
}

function mergeWithUser(c: StoredCustomer, u: User | undefined): Customer {
  if (!u) return emptyEnrichment(c)
  const blockedInOrg = isBlockedCustomer(c)
  const name = resolveSubjectName(c.userId, u, 'Cliente', { blockedInOrg }) ?? ''
  return {
    ...c,
    name,
    mobile: blockedInOrg ? '' : (u.mobile ?? ''),
    birthDate: blockedInOrg ? null : u.birthDate,
    avatarUrl: resolveSubjectAvatar(u, { blockedInOrg }),
    hasAccount: u.claimedAt !== null,
    archivedAt: c.archivedAt ?? null,
    deactivatedAt: c.deactivatedAt ?? null,
  }
}

export async function enrichCustomers(
  _orgId: string,
  customers: readonly StoredCustomer[],
): Promise<Customer[]> {
  if (customers.length === 0) return []
  const users = await getUsersByIds(customers.map((c) => c.userId))
  return customers.map((c) => mergeWithUser(c, users.get(c.userId)))
}

export async function listCustomersForOrg(orgId: string): Promise<Customer[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db.from('customers').select('*').eq('org_id', orgId).order('id').range(from, to),
  )
  return enrichCustomers(orgId, rows.map(customerFromRow))
}

export async function listActiveCustomersForOrg(orgId: string): Promise<Customer[]> {
  const all = await listCustomersForOrg(orgId)
  return all.filter((c) => c.archivedAt === null && c.deactivatedAt === null)
}

export async function listCustomerIdsInUnit(orgId: string, unitId: string): Promise<Set<string>> {
  const db = await sessionDb()
  const ids = await readAllPages((from, to) =>
    db.rpc('customer_ids_in_unit', { p_org_id: orgId, p_unit_id: unitId }).range(from, to),
  )
  return new Set(ids)
}

/** @remarks Active customers that belong to the unit (home unit, activity there, or no unit yet); a null unit falls back to the whole org. */
export async function listActiveCustomersInUnit(
  orgId: string,
  unitId: string | null,
): Promise<Customer[]> {
  if (!unitId) return listActiveCustomersForOrg(orgId)
  const [customers, ids] = await Promise.all([
    listActiveCustomersForOrg(orgId),
    listCustomerIdsInUnit(orgId, unitId),
  ])
  return customers.filter((c) => ids.has(c.id))
}

export async function claimCustomerHomeUnit(
  orgId: string,
  customerId: string,
  unitId: string,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('customers')
      .update({ home_unit_id: unitId })
      .eq('org_id', orgId)
      .eq('id', customerId)
      .is('home_unit_id', null),
  )
}

export async function getCustomerById(orgId: string, customerId: string): Promise<Customer | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('customers').select('*').eq('org_id', orgId).eq('id', customerId).maybeSingle(),
  )
  if (!row) return null
  const [enriched] = await enrichCustomers(orgId, [customerFromRow(row)])
  return enriched ?? null
}

export async function getCustomerUserId(orgId: string, customerId: string): Promise<string | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('customers')
      .select('user_id')
      .eq('org_id', orgId)
      .eq('id', customerId)
      .maybeSingle(),
  )
  return row?.user_id ?? null
}
