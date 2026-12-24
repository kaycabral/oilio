import 'server-only'

import type { ScaleLabelLayout } from '@/domain/utils/scale-label'
import { DEFAULT_SCALE_LAYOUT } from '@/domain/utils/scale-label'
import { loadNfceSettings } from '@/features/fiscal/adapters/load-nfce'
import { loadRecentSales, type PosRecentSale } from '@/features/pos/adapters/load-recent-sales'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { canVoidSales, type RequiredOrgCtx } from '@/shared/org/membership'

export type PosNfce = {
  readonly enabled: boolean
  readonly autoIssue: boolean
  readonly buyerIdThresholdCents: number | null
  readonly unitState: string | null
  readonly timeZone: string
}

export type PosData = {
  readonly unitId: string
  readonly unitName: string
  readonly operatorName: string
  readonly scaleLayout: ScaleLabelLayout
  readonly nfce: PosNfce
  readonly canVoidSales: boolean
  readonly recentSales: PosRecentSale[]
}

/** @remarks The catalog is not part of the page: the checkout keeps it on the device and syncs it (`syncPosCatalog`). */
export async function loadPos(ctx: RequiredOrgCtx): Promise<PosData | null> {
  const orgId = ctx.membership.orgId
  const { units, activeUnitId } = await resolveActiveUnit(ctx.membership)
  const unit = units.find((u) => u.id === activeUnitId)
  if (!unit) return null

  const [settings, recentSales] = await Promise.all([
    loadNfceSettings(orgId, unit.id),
    loadRecentSales(orgId, unit.id),
  ])

  return {
    unitId: unit.id,
    unitName: unit.name,
    operatorName: ctx.user.displayName ?? ctx.session.displayName ?? ctx.session.email ?? '',
    scaleLayout: settings
      ? { codeLength: settings.scaleCodeLength, value: settings.scaleValue }
      : DEFAULT_SCALE_LAYOUT,
    nfce: {
      enabled: settings?.enabled ?? false,
      autoIssue: (settings?.enabled ?? false) && (settings?.autoIssue ?? false),
      buyerIdThresholdCents: settings?.buyerIdThresholdCents ?? null,
      unitState: unit.address.state || null,
      timeZone: unit.timezone,
    },
    canVoidSales: canVoidSales(ctx.membership),
    recentSales,
  }
}
