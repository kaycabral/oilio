'use client'

import { operatesCrossUnit } from '@/domain'
import type { UnitBillingBadge } from '@/domain/billing/unit-plan'
import { NewOrgDialog } from '@/features/company/ui/NewOrgDialog'
import { settingsHash } from '@/features/settings/core/settings-sections'
import { openSettings } from '@/features/settings/ui/open-settings'
import { UnitCreateDialog } from '@/features/units/ui/UnitCreateDialog'
import { useCapability, useOrg } from '@/shared/org/org-context'
import {
  Avatar,
  AvatarFallback,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  initials,
  USER_MENU_WIDTH,
} from '@cbrl/design'
import { ArrowLeftRight, Plus, Store } from 'lucide-react'
import { createContext, useContext, useState, useTransition, type ReactNode } from 'react'

type OrgMenuActions = { openNewOrg: () => void; openNewUnit: () => void }

const OrgMenuContext = createContext<OrgMenuActions | null>(null)

export function OrgMenuProvider({ children }: { children: ReactNode }) {
  const [creatingOrg, setCreatingOrg] = useState(false)
  const [creatingUnit, setCreatingUnit] = useState(false)
  return (
    <OrgMenuContext.Provider
      value={{ openNewOrg: () => setCreatingOrg(true), openNewUnit: () => setCreatingUnit(true) }}
    >
      {children}
      <NewOrgDialog
        open={creatingOrg}
        onOpenChange={setCreatingOrg}
        onCreated={() => {
          openSettings('organizations')
        }}
      />
      {creatingUnit ? <UnitCreateDialog open onOpenChange={setCreatingUnit} /> : null}
    </OrgMenuContext.Provider>
  )
}

export function useOrgMenuActions(): OrgMenuActions | null {
  return useContext(OrgMenuContext)
}

export function OrgAvatar({
  orgId,
  name,
  size = 'default',
}: {
  orgId: string
  name: string
  size?: 'default' | 'sm'
}) {
  return (
    <Avatar size={size} shape="square" aria-hidden>
      <AvatarFallback colorSeed={orgId}>{initials(name, null)}</AvatarFallback>
    </Avatar>
  )
}

function isUnitDue(badge: UnitBillingBadge | undefined): boolean {
  return badge === 'due' || badge === 'paused'
}

/** @remarks A unit whose payment is pending, flagged to whoever manages billing. */
export function UnitDueDot() {
  return (
    <span
      className="bg-destructive size-2 shrink-0 rounded-full"
      role="img"
      aria-label="Pagamento pendente"
    />
  )
}

export function useOrgUnitContext() {
  const { org, orgs, units, activeUnitId, unitLocked, membership, unitBilling } = useOrg()
  const activeUnit = units.find((u) => u.id === activeUnitId) ?? null
  const dueUnitIds = membership.permissions.canManageBilling
    ? units.filter((u) => isUnitDue(unitBilling?.[u.id])).map((u) => u.id)
    : []
  return {
    orgId: org.id,
    orgName: org.name,
    unitLabel: activeUnit?.name ?? 'Sem unidade',
    dueUnitIds,
    otherUnitDue: dueUnitIds.some((id) => id !== activeUnitId),
    canSwitchOrg: orgs.length >= 2,
    canSwitchUnit: !unitLocked && units.length >= 2,
  }
}

export function OrgUnitMenuItems() {
  const { org, orgs, units, activeUnitId, membership, setActiveUnit, setActiveOrg } = useOrg()
  const { canSwitchOrg, canSwitchUnit, dueUnitIds } = useOrgUnitContext()
  const actions = useContext(OrgMenuContext)
  const [pending, startTransition] = useTransition()
  const unitsUnlimited = useCapability('units.unlimited')
  const canCreateOrg = actions !== null && membership.permissions.canManageOperators
  const canCreateUnit = actions !== null && operatesCrossUnit(membership)
  const unitNeedsUpgrade = !unitsUnlimited && units.length > 0

  if (!canSwitchOrg && !canSwitchUnit && !canCreateOrg && !canCreateUnit) return null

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
      {canSwitchUnit || canCreateUnit ? (
        <>
          <DropdownMenuLabel>Unidades</DropdownMenuLabel>
          {units.length > 0 ? (
            <DropdownMenuRadioGroup value={activeUnitId ?? ''} onValueChange={onSelectUnit}>
              {units.map((u) => (
                <DropdownMenuRadioItem key={u.id} value={u.id} disabled={pending || !canSwitchUnit}>
                  <Store aria-hidden="true" />
                  <span className="truncate">{u.name}</span>
                  {dueUnitIds.includes(u.id) ? <UnitDueDot /> : null}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          ) : null}
          {canCreateUnit ? (
            <NewUnitItem needsUpgrade={unitNeedsUpgrade} onOpen={() => actions?.openNewUnit()} />
          ) : null}
          <DropdownMenuSeparator />
        </>
      ) : null}
      {canSwitchOrg ? (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={pending}>
            <ArrowLeftRight aria-hidden="true" />
            Trocar negócio
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className={USER_MENU_WIDTH}>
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
        <DropdownMenuItem variant="highlight" onSelect={() => actions?.openNewOrg()}>
          <Plus aria-hidden="true" />
          Novo negócio
        </DropdownMenuItem>
      ) : null}
      {canSwitchOrg || canCreateOrg ? <DropdownMenuSeparator /> : null}
    </>
  )
}

function NewUnitItem({ needsUpgrade, onOpen }: { needsUpgrade: boolean; onOpen: () => void }) {
  if (needsUpgrade) {
    return (
      <DropdownMenuItem variant="highlight" asChild>
        <a href={settingsHash('billing')}>
          <Plus aria-hidden="true" />
          Nova unidade
        </a>
      </DropdownMenuItem>
    )
  }
  return (
    <DropdownMenuItem variant="highlight" onSelect={onOpen}>
      <Plus aria-hidden="true" />
      Nova unidade
    </DropdownMenuItem>
  )
}
