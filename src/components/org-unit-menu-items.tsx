'use client'

import { UnitBillingTag } from '@/features/units/ui/UnitBillingTag'

import { operatesCrossUnit } from '@/domain'
import type { UnitBillingBadge } from '@/domain/billing/unit-plan'
import { useUpgradeCheckout } from '@/features/billing/ui/use-upgrade-checkout'
import { NewOrgDialog } from '@/features/company/ui/NewOrgDialog'
import { SETTINGS_HOST_ROUTE, settingsUrl } from '@/features/settings/core/settings-sections'
import { openSettings } from '@/features/settings/ui/open-settings'
import {
  recentUnits,
  searchUnits,
  UNIT_MENU_INLINE_LIMIT,
  type RecentUnits,
} from '@/features/units/core/unit-switcher'
import { UnitCreateDialog } from '@/features/units/ui/UnitCreateDialog'
import { useRecentUnits } from '@/features/units/ui/use-recent-units'
import { forgetOfflineAgenda } from '@/shared/offline/offline-agenda-storage'
import { useCapability, useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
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
  SearchInput,
} from '@cbrl/design'
import { Plus, Store } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { createContext, useContext, useState, useTransition, type ReactNode } from 'react'

type OrgMenuActions = { openNewOrg: () => void; openNewUnit: () => void }

const OrgMenuContext = createContext<OrgMenuActions | null>(null)

/** @remarks A new business has no unit yet, so the current page may redirect once it becomes active; Negócios opens on the settings host first, and the switch then revalidates that page. */
export function OrgMenuProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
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
          if (pathname === SETTINGS_HOST_ROUTE) openSettings('organizations')
          else router.push(toRoute(settingsUrl('organizations')))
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
      className="bg-destructive inline-block size-2 shrink-0 rounded-full"
      role="img"
      aria-label="Pagamento pendente"
    />
  )
}

/** @remarks Next to the business name: another unit of it has a pending payment. */
export function OrgDueStatus() {
  const { otherUnitDue } = useOrgUnitContext()
  return otherUnitDue ? <UnitDueDot /> : null
}

/** @remarks Next to the active unit: its paid plan tag; nothing on the free plan. */
export function UnitPlanStatus() {
  const { activeBilling } = useOrgUnitContext()
  return activeBilling === 'paid' ? <UnitBillingTag badge="paid" /> : null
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
    activeBilling:
      membership.permissions.canManageBilling && activeUnitId
        ? unitBilling?.[activeUnitId]
        : undefined,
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
  const { recent, remember } = useRecentUnits(org.id)

  if (!canSwitchOrg && !canSwitchUnit && !canCreateOrg && !canCreateUnit) return null

  function onSelectUnit(unitId: string) {
    if (unitId === activeUnitId) return
    remember(unitId, units, activeUnitId)
    startTransition(() => {
      void setActiveUnit(unitId)
    })
  }

  function onSelectOrg(orgId: string) {
    if (orgId === org.id) return
    startTransition(() => {
      forgetOfflineAgenda()
      void setActiveOrg(orgId)
    })
  }

  return (
    <>
      {canSwitchOrg ? (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger value={org.name}>Trocar negócio</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-56">
            <DropdownMenuRadioGroup value={org.id} onValueChange={onSelectOrg}>
              {orgs.map((t) => (
                <DropdownMenuRadioItem key={t.id} value={t.id} disabled={pending}>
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
      {canSwitchUnit || canCreateUnit ? (
        <>
          <DropdownMenuLabel>Unidades</DropdownMenuLabel>
          {units.length > 0 ? (
            <UnitChoices
              units={units}
              recent={recent}
              activeUnitId={activeUnitId}
              dueUnitIds={dueUnitIds}
              disabled={pending || !canSwitchUnit}
              onSelect={onSelectUnit}
            />
          ) : null}
          {canCreateUnit ? (
            <NewUnitItem needsUpgrade={unitNeedsUpgrade} onOpen={() => actions?.openNewUnit()} />
          ) : null}
          <DropdownMenuSeparator />
        </>
      ) : null}
    </>
  )
}

type MenuUnit = { id: string; name: string }

function UnitChoices({
  units,
  recent,
  activeUnitId,
  dueUnitIds,
  disabled,
  onSelect,
}: {
  units: readonly MenuUnit[]
  recent: RecentUnits
  activeUnitId: string | null
  dueUnitIds: readonly string[]
  disabled: boolean
  onSelect: (unitId: string) => void
}) {
  const [query, setQuery] = useState('')
  const compact = units.length > UNIT_MENU_INLINE_LIMIT
  const shown = compact ? recentUnits(units, recent, activeUnitId) : units
  const found = searchUnits(units, query)
  const radio = (list: readonly MenuUnit[]) => (
    <DropdownMenuRadioGroup value={activeUnitId ?? ''} onValueChange={onSelect}>
      {list.map((u) => (
        <DropdownMenuRadioItem key={u.id} value={u.id} disabled={disabled}>
          <Store aria-hidden="true" />
          <span className="truncate">{u.name}</span>
          {dueUnitIds.includes(u.id) ? <UnitDueDot /> : null}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )
  if (!compact) return radio(shown)
  return (
    <>
      {radio(shown)}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger value={`${units.length} unidades`}>
          Todas as unidades
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-64">
          <div className="p-1">
            <SearchInput
              autoComplete="off"
              aria-label="Buscar unidade"
              placeholder="Buscar unidade"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onClear={() => setQuery('')}
              clearLabel="Limpar busca"
              onKeyDown={(event) => event.stopPropagation()}
            />
          </div>
          {found.length > 0 ? (
            radio(found)
          ) : (
            <DropdownMenuLabel className="text-muted-foreground font-normal">
              Nenhuma unidade encontrada
            </DropdownMenuLabel>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  )
}

function NewUnitItem({ needsUpgrade, onOpen }: { needsUpgrade: boolean; onOpen: () => void }) {
  const { upgrade } = useUpgradeCheckout()
  return (
    <DropdownMenuItem variant="highlight" onSelect={needsUpgrade ? upgrade : onOpen}>
      <Plus aria-hidden="true" />
      Nova unidade
    </DropdownMenuItem>
  )
}
