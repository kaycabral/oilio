import 'server-only'

import { isCatalogProduct, measureUnitOf } from '@/domain'
import type { ScaleLabelLayout } from '@/domain/utils/scale-label'
import { loadScaleLayout } from '@/features/fiscal/adapters/load-nfce'
import type { PosProduct } from '@/features/pos/core/cart'
import { listCatalogItems } from '@/shared/db/catalog-item-read'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import type { RequiredOrgCtx } from '@/shared/org/membership'

export type PosData = {
  readonly unitId: string
  readonly unitName: string
  readonly operatorName: string
  readonly products: readonly PosProduct[]
  readonly scaleLayout: ScaleLabelLayout
}

/**
 * @remarks The whole priced, active product catalog of the active unit goes to
 * the checkout up front, so a scan resolves on the device without a round trip.
 */
export async function loadPos(ctx: RequiredOrgCtx): Promise<PosData | null> {
  const orgId = ctx.membership.orgId
  const { units, activeUnitId } = await resolveActiveUnit(ctx.membership)
  const unit = units.find((u) => u.id === activeUnitId)
  if (!unit) return null

  const [items, scaleLayout] = await Promise.all([
    listCatalogItems(orgId, { activeOnly: true, unitIds: [unit.id] }),
    loadScaleLayout(orgId, unit.id),
  ])

  const products = items
    .filter(isCatalogProduct)
    .filter((item) => item.priceCents > 0)
    .map((item) => ({
      id: item.id,
      name: item.name,
      priceCents: item.priceCents,
      measureUnit: measureUnitOf(item),
      sku: item.sku,
      gtin14: item.gtin14,
    }))

  return {
    unitId: unit.id,
    unitName: unit.name,
    operatorName: ctx.user.displayName ?? ctx.session.displayName ?? ctx.session.email ?? '',
    products,
    scaleLayout,
  }
}
