'use client'

import { OrgAvatar } from '@/components/org-avatar'
import { canManageOrg, operatesCrossUnit } from '@/domain'
import { NewOrgDialog } from '@/features/company/ui/NewOrgDialog'
import { settingsHash } from '@/features/settings/core/settings-sections'
import { useOrg } from '@/shared/org/org-context'
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@cbrl/design'
import { ArrowLeftRight, Pencil, Plus, Store } from 'lucide-react'
import { createContext, useContext, useState, useTransition, type ReactNode } from 'react'

const NewOrgContext = createContext<(() => void) | null>(null)

export function OrgMenuProvider({ children }: { children: ReactNode }) {
  const [creating, setCreating] = useState(false)
  return (
    <NewOrgContext.Provider value={() => setCreating(true)}>
      {children}
      <NewOrgDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={() => {
          window.location.hash = settingsHash('organizations')
        }}
      />
    </NewOrgContext.Provider>
  )
}

export function useOrgUnitContext() {
  const { org, orgs, units, activeUnitId, unitLocked } = useOrg()
  const activeUnit = units.find((u) => u.id === activeUnitId) ?? null
  return {
    orgId: org.id,
    orgName: org.name,
    unitLabel: activeUnit?.name ?? 'Sem unidade',
    canSwitchOrg: orgs.length >= 2,
    canSwitchUnit: !unitLocked && units.length >= 2,
  }
}

export function OrgUnitMenuItems() {
  const { org, orgs, units, activeUnitId, membership, setActiveUnit, setActiveOrg } = useOrg()
  const { canSwitchOrg, canSwitchUnit } = useOrgUnitContext()
  const openNewOrg = useContext(NewOrgContext)
  const [pending, startTransition] = useTransition()
  const canCreateOrg = openNewOrg !== null && canManageOrg(membership.role)
  const canEditOrg = operatesCrossUnit(membership)

  if (!canSwitchOrg && !canSwitchUnit && !canCreateOrg && !canEditOrg) return null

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
          <DropdownMenuSeparator />
        </>
      ) : null}
      {canSwitchOrg ? (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={pending}>
            <ArrowLeftRight aria-hidden="true" />
            Trocar negócio
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-60">
            <DropdownMenuRadioGroup value={org.id} onValueChange={onSelectOrg}>
              {orgs.map((t) => (
                <DropdownMenuRadioItem key={t.id} value={t.id}>
                  <OrgAvatar orgId={t.id} name={t.name} size="sm" />
                  <span className="truncate">{t.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      ) : null}
      {canCreateOrg ? (
        <DropdownMenuItem onSelect={() => openNewOrg()}>
          <Plus aria-hidden="true" />
          Novo negócio…
        </DropdownMenuItem>
      ) : null}
      {canEditOrg ? (
        <DropdownMenuItem asChild>
          <a href={settingsHash('organizations')}>
            <Pencil aria-hidden="true" />
            Editar negócio…
          </a>
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
    </>
  )
}
