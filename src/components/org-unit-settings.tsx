'use client'

import { operatesCrossUnit } from '@/domain'
import { useUpgradeCheckout } from '@/features/billing/ui/use-upgrade-checkout'
import { searchUnits, UNIT_MENU_INLINE_LIMIT } from '@/features/units/core/unit-switcher'
import { useRecentUnitIds } from '@/features/units/ui/use-recent-units'
import { useCapability, useOrg } from '@/shared/org/org-context'
import { GroupedList, GroupedListItem, SearchInput } from '@cbrl/design'
import { Lock, Plus, Store } from 'lucide-react'
import { useState, useTransition } from 'react'
import { OrgAvatar, UnitDueDot, useOrgMenuActions, useOrgUnitContext } from './org-unit-menu-items'

/**
 * Phones: the unit and business switcher inside Configurações (the drawer's
 * account button opens the settings, not a menu). Units of the active business
 * first — searchable when there are many — then the businesses.
 *
 * @remarks Only the active business's units are loaded; picking another
 * business lands on its own default unit.
 */
export function OrgUnitSettings({ onSwitched }: { onSwitched: () => void }) {
  const { org, orgs, units, activeUnitId, membership, setActiveUnit, setActiveOrg } = useOrg()
  const { canSwitchUnit, dueUnitIds } = useOrgUnitContext()
  const actions = useOrgMenuActions()
  const [pending, startTransition] = useTransition()
  const [query, setQuery] = useState('')
  const { remember } = useRecentUnitIds(org.id)
  const { upgrade } = useUpgradeCheckout()
  const unitsUnlimited = useCapability('units.unlimited')
  const canCreateOrg = actions !== null && membership.permissions.canManageOperators
  const canCreateUnit = actions !== null && operatesCrossUnit(membership)
  const unitNeedsUpgrade = !unitsUnlimited && units.length > 0
  const searchable = units.length > UNIT_MENU_INLINE_LIMIT
  const shown = searchable ? searchUnits(units, query) : units

  function onSelectUnit(unitId: string) {
    if (unitId === activeUnitId) return
    remember(unitId)
    onSwitched()
    startTransition(() => {
      void setActiveUnit(unitId)
    })
  }

  function onSelectOrg(orgId: string) {
    if (orgId === org.id) return
    onSwitched()
    startTransition(() => {
      void setActiveOrg(orgId)
    })
  }

  return (
    <>
      <GroupedList title={`Unidades de ${org.name}`}>
        {searchable ? (
          <div className="p-2">
            <SearchInput
              aria-label="Buscar unidade"
              placeholder="Buscar unidade"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onClear={() => setQuery('')}
              clearLabel="Limpar busca"
            />
          </div>
        ) : null}
        {shown.map((u) => {
          const current = u.id === activeUnitId
          return (
            <GroupedListItem
              key={u.id}
              icon={<Store />}
              aria-current={current || undefined}
              accessory={current ? 'check' : undefined}
              value={dueUnitIds.includes(u.id) ? <UnitDueDot /> : undefined}
              disabled={pending || (!current && !canSwitchUnit)}
              onClick={() => onSelectUnit(u.id)}
            >
              {u.name}
            </GroupedListItem>
          )
        })}
        {searchable && shown.length === 0 ? (
          <p className="text-muted-foreground px-4 py-3 text-base">Nenhuma unidade encontrada</p>
        ) : null}
        {canCreateUnit ? (
          <GroupedListItem
            icon={<Plus />}
            className="text-info"
            accessory={unitNeedsUpgrade ? <Lock className="text-muted-foreground" /> : undefined}
            onClick={unitNeedsUpgrade ? upgrade : () => actions?.openNewUnit()}
          >
            Nova unidade
          </GroupedListItem>
        ) : null}
      </GroupedList>
      <GroupedList title="Negócios">
        {orgs.map((o) => {
          const current = o.id === org.id
          return (
            <GroupedListItem
              key={o.id}
              icon={<OrgAvatar orgId={o.id} name={o.name} size="sm" />}
              aria-current={current || undefined}
              accessory={current ? 'check' : undefined}
              disabled={pending}
              onClick={() => onSelectOrg(o.id)}
            >
              {o.name}
            </GroupedListItem>
          )
        })}
        {canCreateOrg ? (
          <GroupedListItem
            icon={<Plus />}
            className="text-info"
            onClick={() => actions?.openNewOrg()}
          >
            Novo negócio
          </GroupedListItem>
        ) : null}
      </GroupedList>
    </>
  )
}
