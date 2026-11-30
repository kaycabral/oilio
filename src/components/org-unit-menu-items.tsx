'use client'

import { useOrg } from '@/shared/org/org-context'
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@cbrl/design'
import { Building2, Store } from 'lucide-react'
import { useTransition } from 'react'

export function useOrgUnitContext() {
  const { org, orgs, units, activeUnitId, unitLocked } = useOrg()
  const activeUnit = units.find((u) => u.id === activeUnitId) ?? null
  return {
    orgName: org.name,
    unitLabel: activeUnit?.name ?? 'Sem unidade',
    canSwitchOrg: orgs.length >= 2,
    canSwitchUnit: !unitLocked && units.length >= 2,
  }
}

export function OrgUnitMenuItems() {
  const { org, orgs, units, activeUnitId, setActiveUnit, setActiveOrg } = useOrg()
  const { canSwitchOrg, canSwitchUnit } = useOrgUnitContext()
  const [pending, startTransition] = useTransition()

  if (!canSwitchOrg && !canSwitchUnit) return null

  function onSelectUnit(unitId: string) {
    if (unitId === activeUnitId) return
    startTransition(() => {
      void setActiveUnit(unitId)
    })
  }

  function onSelectOrg(orgId: string) {
    if (orgId === org.id) return
    startTransition(() => {
      void setActiveOrg(orgId)
    })
  }

  return (
    <>
      {canSwitchUnit ? (
        <>
          <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
            Unidades
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup value={activeUnitId ?? ''} onValueChange={onSelectUnit}>
            {units.map((u) => (
              <DropdownMenuRadioItem key={u.id} value={u.id} disabled={pending}>
                <Store aria-hidden="true" />
                <span className="truncate">{u.name}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </>
      ) : null}
      {canSwitchOrg ? (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={pending}>
            <Building2 aria-hidden="true" />
            Trocar negócio
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-56">
            <DropdownMenuRadioGroup value={org.id} onValueChange={onSelectOrg}>
              {orgs.map((t) => (
                <DropdownMenuRadioItem key={t.id} value={t.id}>
                  <span className="truncate">{t.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      ) : null}
      <DropdownMenuSeparator />
    </>
  )
}
