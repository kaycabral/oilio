'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import { isCompanyUnitFiscal, type Unit, type UnitHoursMode } from '@/domain'
import type { UnitBillingBadge } from '@/domain/billing/unit-plan'
import {
  loadOrganizationsSection,
  type OrganizationsSectionData,
} from '@/features/settings/adapters/settings-loaders'
import { deleteUnit } from '@/features/units/adapters/units.actions'
import { UnitEditDialog } from '@/features/units/ui/UnitEditDialog'
import {
  AppBarActions,
  AppBarButton,
  Badge,
  Button,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'
import { Pencil, Plus } from 'lucide-react'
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

function unitActions({
  unit,
  canManage,
  canDelete,
  removable,
  onEdit,
}: {
  unit: Unit
  canManage: boolean
  canDelete: boolean
  removable: boolean
  onEdit: () => void
}): RowAction[] {
  if (!canManage) return []
  const actions: RowAction[] = [
    { kind: 'button', label: 'Editar', icon: <Pencil />, onClick: onEdit },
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
  manage,
  onCreate,
  billing,
}: {
  units: readonly Unit[]
  manage: boolean
  onCreate: (() => void) | null
  billing?: Readonly<Record<string, UnitBillingBadge>>
}) {
  const managed = useManagedUnits(manage, units)
  const deletable = new Map(managed?.units.map((u) => [u.id, u.canDelete]))
  const [editing, setEditing] = useState<Unit | null>(null)
  return (
    <>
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
            onEdit={() => setEditing(unit)}
            canManage={managed?.canManage ?? false}
            canDelete={managed?.canDelete ?? false}
            removable={deletable.get(unit.id) ?? false}
            billing={billing?.[unit.id]}
          />
        ))}
      </SettingsGroup>
      {editing ? (
        <UnitEditDialog
          key={editing.id}
          unit={editing}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
        />
      ) : null}
    </>
  )
}

function UnitRow({
  unit,
  onEdit,
  canManage,
  canDelete,
  removable,
  billing,
}: {
  unit: Unit
  onEdit: () => void
  canManage: boolean
  canDelete: boolean
  removable: boolean
  billing: UnitBillingBadge | undefined
}) {
  const actions = unitActions({ unit, canManage, canDelete, removable, onEdit })
  return (
    <SettingsItem as="li" label={unit.name} description={canManage ? unitDetails(unit) : undefined}>
      {billing ? <UnitBillingStatus badge={billing} /> : null}
      {actions.length > 0 ? (
        <RowActions actions={actions} label={`Ações da unidade ${unit.name}`} />
      ) : null}
    </SettingsItem>
  )
}

const BILLING_LABEL: Record<UnitBillingBadge, string> = {
  free: 'Grátis',
  paid: 'Pro',
  due: 'Pagamento pendente',
  paused: 'Pausada',
}

function UnitBillingStatus({ badge }: { badge: UnitBillingBadge }) {
  const alert = badge === 'due' || badge === 'paused'
  return <Badge variant={alert ? 'destructive' : 'outline'}>{BILLING_LABEL[badge]}</Badge>
}
