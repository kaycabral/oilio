import 'server-only'

import type { ScaleLabelLayout } from '@/domain/utils/scale-label'
import { loadScaleLayout } from '@/features/fiscal/adapters/load-nfce'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import type { RequiredOrgCtx } from '@/shared/org/membership'

export type PosData = {
  readonly unitId: string
  readonly unitName: string
  readonly operatorName: string
  readonly scaleLayout: ScaleLabelLayout
}

/** @remarks The catalog is not part of the page: the checkout keeps it on the device and syncs it (`syncPosCatalog`). */
export async function loadPos(ctx: RequiredOrgCtx): Promise<PosData | null> {
  const orgId = ctx.membership.orgId
  const { units, activeUnitId } = await resolveActiveUnit(ctx.membership)
  const unit = units.find((u) => u.id === activeUnitId)
  if (!unit) return null

  const scaleLayout = await loadScaleLayout(orgId, unit.id)

  return {
    unitId: unit.id,
    unitName: unit.name,
    operatorName: ctx.user.displayName ?? ctx.session.displayName ?? ctx.session.email ?? '',
    scaleLayout,
  }
}
