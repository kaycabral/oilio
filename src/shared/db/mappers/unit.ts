import { TaxIdentity } from '@/domain/types/tax'
import { StoredUnit, type Unit, type UnitPii } from '@/domain/types/unit'
import { isUnitPubliclyLive } from '@/domain/utils/business-hours'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull, toJsonOrNull, toJsonValue } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeStoredUnit = Schema.decodeUnknownSync(StoredUnit)
const decodeTaxIdentity = Schema.decodeUnknownSync(Schema.NullOr(TaxIdentity))

export function storedUnitFromRow(row: Tables<'units'>): StoredUnit {
  return decodeStoredUnit({
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    slug: row.slug,
    timezone: row.timezone,
    archivedAt: isoOrNull(row.archived_at),
    agenda: row.agenda,
    fiscal: row.fiscal,
    address: row.address,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function unitFromRow(row: Tables<'units'>): Unit {
  return { ...storedUnitFromRow(row), mobile: row.mobile ?? '', email: row.email }
}

export function unitTaxIdentityFromRow(
  row: Pick<Tables<'units'>, 'tax_identity'>,
): TaxIdentity | null {
  return decodeTaxIdentity(row.tax_identity ?? null)
}

export function unitToRow(unit: StoredUnit): TablesInsert<'units'> {
  return {
    org_id: unit.orgId,
    id: unit.id,
    name: unit.name,
    slug: unit.slug,
    timezone: unit.timezone,
    archived_at: unit.archivedAt,
    agenda_mode: unit.agenda.mode,
    fiscal_kind: unit.fiscal.kind,
    address: toJsonValue(unit.address),
    agenda: toJsonValue(unit.agenda),
    fiscal: toJsonValue(unit.fiscal),
    public_visible: isUnitPubliclyLive(unit),
    created_at: unit.createdAt,
    updated_at: unit.updatedAt,
  }
}

export function unitPiiToRow(pii: UnitPii): Pick<TablesInsert<'units'>, 'mobile' | 'email'> {
  return { mobile: pii.mobile === '' ? null : pii.mobile, email: pii.email }
}

export function unitTaxIdentityToRow(
  taxIdentity: TaxIdentity | null,
): Pick<TablesInsert<'units'>, 'tax_identity'> {
  return { tax_identity: toJsonOrNull(taxIdentity) }
}
