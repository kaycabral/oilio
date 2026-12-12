import { isCatalogService } from '@/domain'

import { getCatalogItemById } from '@/shared/db/catalog-item-read'
export async function validateServiceUnitIntersection(
  orgId: string,
  catalogServiceIds: string[],
  proUnitIds: string[],
): Promise<string | null> {
  if (catalogServiceIds.length === 0) return null
  const proUnitSet = new Set(proUnitIds)
  for (const sid of catalogServiceIds) {
    const item = await getCatalogItemById(orgId, sid)
    if (!item) return `Serviço ${sid} não encontrado`
    if (!isCatalogService(item)) return `Item ${sid} não é um serviço`
    if (!proUnitSet.has(item.unitId)) {
      return `Serviço "${item.name}" é de uma unidade onde o profissional não atende.`
    }
  }
  return null
}
