'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import { isCompanyUnitFiscal, type Unit, type UnitHoursMode } from '@/domain'
import {
  loadOrganizationsSection,
  type OrganizationsSectionData,
} from '@/features/settings/adapters/settings-loaders'
import { deleteUnit } from '@/features/units/adapters/units.actions'
import { toRoute } from '@/shared/routes'
import {
  AppBarActions,
  AppBarButton,
  Button,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'
import { Check, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'

const HOURS_MODE_LABELS: Record<UnitHoursMode, string> = {
  fixed: 'Horário fixo',
  always_open: 'Sempre aberto',
  appointment: 'Por agendamento',
}

function formatAddress(unit: Unit): string {
  const { street, number, city, state } = unit.address
  return `${street}${number ? `, ${number}` : ''} — ${city}/${state}`
}

function unitDetails(unit: Unit): string {
  const fiscal = isCompanyUnitFiscal(unit.fiscal) ? 'Formalizada' : 'Informal'
  return `${formatAddress(unit)} · ${HOURS_MODE_LABELS[unit.agenda.mode]} · ${fiscal}`
}

function unitActions(
  unit: Unit,
  canManage: boolean,
  canDelete: boolean,
  removable: boolean,
): RowAction[] {
  if (!canManage) return []
  const actions: RowAction[] = [
    { kind: 'link', label: 'Editar', href: toRoute(`/units/${unit.id}`) },
  ]
  if (!canDelete) return actions
  actions.push({
    kind: 'delete',
    action: () => deleteUnit(unit.id),
    title: `Excluir unidade "${unit.name}"?`,
    description: removable
      ? 'A unidade será removida em definitivo. Nenhum profissional ativo ou agendamento futuro a referencia.'
      : 'A unidade tem profissional ativo ou agendamento futuro. Ela sai das listas e dos seletores, mas o histórico é preservado.',
    confirmText: unit.name,
  })
  return actions
}

type ManagedUnits = Pick<OrganizationsSectionData, 'units' | 'canManage' | 'canDelete'>

function useManagedUnits(enabled: boolean, units: readonly Unit[]): ManagedUnits | null {
  const [managed, setManaged] = useState<ManagedUnits | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    void loadOrganizationsSection().then((result) => {
      if (live && result.ok) setManaged(result.data)
    })
    return () => {
      live = false
    }
  }, [enabled, units])
  return enabled ? managed : null
}

export function UnitsSettings({
  units,
  activeUnitId,
  manage,
  onSelect,
  onCreate,
}: {
  units: readonly Unit[]
  activeUnitId: string | null
  manage: boolean
  onSelect: ((unitId: string) => void) | null
  onCreate: (() => void) | null
}) {
  const managed = useManagedUnits(manage, units)
  const deletable = new Map(managed?.units.map((u) => [u.id, u.canDelete]))
  return (
    <SettingsGroup
      title="Unidades"
      listLabel={units.length > 0 ? 'Unidades' : undefined}
      action={
        onCreate ? (
          <Button variant="secondary" size="sm" className="max-md:hidden" onClick={onCreate}>
            + Nova unidade
          </Button>
        ) : undefined
      }
    >
      {onCreate ? (
        <AppBarActions>
          <AppBarButton aria-label="Nova unidade" onClick={onCreate}>
            <Plus aria-hidden />
          </AppBarButton>
        </AppBarActions>
      ) : null}
      {units.length === 0 ? (
        <SettingsEmpty>
          Nenhuma unidade ainda. Crie a primeira para começar a atender.
        </SettingsEmpty>
      ) : null}
      {units.map((unit) => (
        <UnitRow
          key={unit.id}
          unit={unit}
          current={unit.id === activeUnitId}
          onSelect={onSelect}
          canManage={managed?.canManage ?? false}
          canDelete={managed?.canDelete ?? false}
          removable={deletable.get(unit.id) ?? false}
        />
      ))}
    </SettingsGroup>
  )
}

function UnitRow({
  unit,
  current,
  onSelect,
  canManage,
  canDelete,
  removable,
}: {
  unit: Unit
  current: boolean
  onSelect: ((unitId: string) => void) | null
  canManage: boolean
  canDelete: boolean
  removable: boolean
}) {
  const actions = unitActions(unit, canManage, canDelete, removable)
  const select = onSelect && !current ? () => onSelect(unit.id) : null
  return (
    <SettingsItem
      as="li"
      label={
        select ? (
          <button type="button" onClick={select} className="w-full cursor-pointer text-left">
            {unit.name}
          </button>
        ) : (
          <span aria-current={current || undefined}>{unit.name}</span>
        )
      }
      description={canManage ? unitDetails(unit) : undefined}
    >
      {current ? <Check aria-label="Unidade atual" className="text-info size-6" /> : null}
      {actions.length > 0 ? (
        <RowActions actions={actions} label={`Ações da unidade ${unit.name}`} />
      ) : null}
    </SettingsItem>
  )
}
