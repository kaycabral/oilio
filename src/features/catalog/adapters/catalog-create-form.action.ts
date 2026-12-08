'use server'

import { requireCan } from '@/shared/org/membership'
import { loadCatalogCreateForm, type CatalogCreateFormData } from './load-catalog'

export async function loadCatalogCreateFormAction(): Promise<CatalogCreateFormData | null> {
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return null
  return loadCatalogCreateForm(r.ctx.membership.orgId)
}
