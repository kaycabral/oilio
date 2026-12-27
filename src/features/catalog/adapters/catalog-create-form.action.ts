'use server'

import { resolveActiveUnit } from '@/shared/org/active-unit'
import { requireCan } from '@/shared/org/membership'
import { loadCatalogCreateForm, type CatalogCreateFormData } from './load-catalog'

export async function loadCatalogCreateFormAction(): Promise<CatalogCreateFormData | null> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return null
  const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
  return loadCatalogCreateForm(r.ctx.membership.orgId, activeUnitId)
}
