'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import { isCompanyUnitFiscal, type Org, type Unit, type UnitHoursMode } from '@/domain'
import { CompanyForm } from '@/features/company/ui/CompanyForm'
import { deleteUnit } from '@/features/units/adapters/units.actions'
import { UnitFormDialog } from '@/features/units/ui/UnitFormDialog'
import type { WithCanDelete } from '@/shared/org/delete-guard'
import { useCapability } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import {
  AppBarActions,
  AppBarButton,
  Badge,
  Button,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

const HOURS_MODE_LABELS: Record<UnitHoursMode, string> = {
  fixed: 'Horário fixo',
  always_open: 'Sempre aberto',
  appointment: 'Por agendamento',
}

function formatAddress(unit: Unit): string {
  const { street, number, city, state } = unit.address
  return `${street}${number ? `, ${number}` : ''} — ${city}/${state}`
}

export function OrganizationsManager({
  org,
  units,
  canManage,
  canDelete,
}: {
  org: Org
  units: WithCanDelete<Unit>[]
  canManage: boolean
  canDelete: boolean
}) {
  const canAddUnit = useCapability('units.unlimited') || units.length === 0

  return (
    <>
      <CompanyForm org={org} canManage={canManage} />

      <SettingsGroup
        title="Unidades"
        action={canManage ? <AddUnitAction canAddUnit={canAddUnit} /> : undefined}
        listLabel={units.length > 0 ? 'Unidades do negócio' : undefined}
      >
        {units.length === 0 ? (
          <SettingsEmpty>
            Nenhuma unidade ainda. Crie a primeira para começar a atender.
          </SettingsEmpty>
        ) : (
          units.map((unit) => (
            <UnitRow key={unit.id} unit={unit} canManage={canManage} canDelete={canDelete} />
          ))
        )}
      </SettingsGroup>
    </>
  )
}

function AddUnitAction({ canAddUnit }: { canAddUnit: boolean }) {
  if (canAddUnit) return <NewUnitAction />
  return (
    <Button asChild variant="secondary" size="sm">
      <Link href={toRoute('/settings/billing')}>Fazer upgrade para nova unidade</Link>
    </Button>
  )
}

function NewUnitAction() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" size="sm" className="max-md:hidden" onClick={() => setOpen(true)}>
        + Nova unidade
      </Button>
      <AppBarActions>
        <AppBarButton aria-label="Nova unidade" onClick={() => setOpen(true)}>
          <Plus aria-hidden />
        </AppBarButton>
      </AppBarActions>
      <UnitFormDialog open={open} onOpenChange={setOpen} />
    </>
  )
}

function UnitRow({
  unit,
  canManage,
  canDelete,
}: {
  unit: WithCanDelete<Unit>
  canManage: boolean
  canDelete: boolean
}) {
  const formalized = isCompanyUnitFiscal(unit.fiscal)
  const actions: RowAction[] = [
    { kind: 'link', label: 'Editar', href: toRoute(`/units/${unit.id}`) },
  ]
  if (canDelete) {
    actions.push({
      kind: 'delete',
      action: () => deleteUnit(unit.id),
      title: `Excluir unidade "${unit.name}"?`,
      description: unit.canDelete
        ? 'A unidade será removida em definitivo. Nenhum profissional ativo ou agendamento futuro a referencia.'
        : 'A unidade tem profissional ativo ou agendamento futuro. Ela sai das listas e dos seletores, mas o histórico é preservado.',
      confirmText: unit.name,
    })
  }

  return (
    <SettingsItem
      as="li"
      label={
        canManage ? (
          <Link href={toRoute(`/units/${unit.id}`)} className="hover:underline">
            {unit.name}
          </Link>
        ) : (
          unit.name
        )
      }
      description={formatAddress(unit)}
    >
      <Badge variant="outline">{HOURS_MODE_LABELS[unit.agenda.mode]}</Badge>
      <Badge variant={formalized ? 'default' : 'secondary'}>
        {formalized ? 'Formalizada' : 'Informal'}
      </Badge>
      {canManage ? <RowActions actions={actions} label={`Ações da unidade ${unit.name}`} /> : null}
    </SettingsItem>
  )
}
