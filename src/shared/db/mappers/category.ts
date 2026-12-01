import { Category } from '@/domain/types/category'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeCategory = Schema.decodeUnknownSync(Category)

export function categoryFromRow(row: Tables<'categories'>): Category {
  return decodeCategory({
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    active: row.active,
    archivedAt: isoOrNull(row.archived_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function categoryToRow(category: Category): TablesInsert<'categories'> {
  return {
    org_id: category.orgId,
    id: category.id,
    name: category.name,
    icon: category.icon,
    color: category.color,
    active: category.active,
    archived_at: category.archivedAt,
    created_at: category.createdAt,
    updated_at: category.updatedAt,
  }
}
