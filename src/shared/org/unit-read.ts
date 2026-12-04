import type { StoredUnit, TaxIdentity, Unit, UnitPii } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { toJsonOrNull } from '@/shared/db/mappers/json'
import { storedUnitFromRow, unitFromRow, unitTaxIdentityFromRow } from '@/shared/db/mappers/unit'
import { must } from '@/shared/db/query'

export type { StoredUnit, UnitPii } from '@/domain'

export async function listUnitsForOrg(orgId: string): Promise<Unit[]> {
  const db = await sessionDb()
  const rows = must(
    await db.from('units').select('*').eq('org_id', orgId).is('archived_at', null).order('name'),
  )
  return rows.map(unitFromRow)
}

/** @remarks Active units minus those on a billing hold: the Stripe subscription quantity. */
export async function countBillableUnits(orgId: string): Promise<number> {
  const db = await sessionDb()
  const [units, holds] = await Promise.all([
    db.from('units').select('id').eq('org_id', orgId).is('archived_at', null),
    db.from('unit_billing_holds').select('unit_id').eq('org_id', orgId),
  ])
  const held = new Set(must(holds).map((h) => h.unit_id))
  return must(units).filter((u) => !held.has(u.id)).length
}

export async function listStoredUnitsForOrg(orgId: string): Promise<StoredUnit[]> {
  const db = await sessionDb()
  const rows = must(await db.from('units').select('*').eq('org_id', orgId).order('name'))
  return rows.map(storedUnitFromRow)
}

export async function getUnitById(orgId: string, unitId: string): Promise<Unit | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('units').select('*').eq('org_id', orgId).eq('id', unitId).maybeSingle(),
  )
  return row ? unitFromRow(row) : null
}

export async function listUnitSlugs(orgId: string): Promise<{ id: string; slug: string }[]> {
  const db = await sessionDb()
  return must(await db.from('units').select('id, slug').eq('org_id', orgId))
}

export async function listUnitIds(orgId: string): Promise<string[]> {
  const db = await sessionDb()
  const rows = must(await db.from('units').select('id').eq('org_id', orgId))
  return rows.map((r) => r.id)
}

export async function listUnitTimezones(
  orgId: string,
): Promise<{ id: string; timezone: string }[]> {
  const db = await sessionDb()
  return must(await db.from('units').select('id, timezone').eq('org_id', orgId))
}

export async function getUnitTimezone(orgId: string, unitId: string): Promise<string | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('units').select('timezone').eq('org_id', orgId).eq('id', unitId).maybeSingle(),
  )
  return row?.timezone ?? null
}

/** @remarks Sets the unit's contact PII (`units.mobile`/`units.email`). */
export async function writeUnitPii(orgId: string, unitId: string, pii: UnitPii): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('units')
      .update({ mobile: pii.mobile, email: pii.email })
      .eq('org_id', orgId)
      .eq('id', unitId),
  )
}

/** @remarks Erases the unit's contact PII in place (LGPD). */
export async function deleteUnitPii(orgId: string, unitId: string): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('units')
      .update({ mobile: null, email: null })
      .eq('org_id', orgId)
      .eq('id', unitId),
  )
}

export async function getUnitTaxIdentity(
  orgId: string,
  unitId: string,
): Promise<TaxIdentity | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('units')
      .select('tax_identity')
      .eq('org_id', orgId)
      .eq('id', unitId)
      .maybeSingle(),
  )
  return row ? unitTaxIdentityFromRow(row) : null
}

export async function writeUnitTaxIdentity(
  orgId: string,
  unitId: string,
  taxIdentity: TaxIdentity | null,
): Promise<void> {
  const db = await sessionDb()
  must(
    await db
      .from('units')
      .update({ tax_identity: toJsonOrNull(taxIdentity) })
      .eq('org_id', orgId)
      .eq('id', unitId),
  )
}
