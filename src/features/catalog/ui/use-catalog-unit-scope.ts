'use client'

import type { CatalogItem, CatalogItemUnitOverride, StoredUnit } from '@/domain'
import { resolveCatalogUnitScope } from '@/features/catalog/core/catalog-item-format'
import { useState, type Dispatch, type SetStateAction } from 'react'

export interface CatalogUnitScope {
  readonly professionalUnitIds: ReadonlySet<string>
  readonly overrideUnitIds: readonly string[]
  readonly overrides: Record<string, CatalogItemUnitOverride>
  readonly overridesOpen: boolean
  readonly setOverridesOpen: Dispatch<SetStateAction<boolean>>
  readonly setOverride: (id: string, patch: CatalogItemUnitOverride | null) => void
}

export function useCatalogUnitScope(
  item: CatalogItem | undefined,
  units: StoredUnit[],
  activeUnitId: string | null,
): CatalogUnitScope {
  const { professionalUnitIds, overrideUnitIds } = resolveCatalogUnitScope(
    item?.unitIds ?? null,
    units,
    activeUnitId,
  )
  const [overrides, setOverrides] = useState<Record<string, CatalogItemUnitOverride>>(
    item?.unitOverrides ?? {},
  )
  const [overridesOpen, setOverridesOpen] = useState<boolean>(() =>
    overrideUnitIds.some((id) => id in (item?.unitOverrides ?? {})),
  )

  function setOverride(id: string, patch: CatalogItemUnitOverride | null): void {
    setOverrides((prev) => {
      const next = { ...prev }
      if (patch === null || Object.keys(patch).length === 0) {
        delete next[id]
      } else {
        next[id] = patch
      }
      return next
    })
  }

  return {
    professionalUnitIds: new Set(professionalUnitIds),
    overrideUnitIds,
    overrides,
    overridesOpen,
    setOverridesOpen,
    setOverride,
  }
}
