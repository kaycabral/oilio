'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import { OrgAvatar } from '@/components/org-unit-menu-items'
import { isCompanyUnitFiscal, type Org, type Unit, type UnitHoursMode } from '@/domain'
import { CompanyForm } from '@/features/company/ui/CompanyForm'
import { NewOrgDialog } from '@/features/company/ui/NewOrgDialog'
import { deleteUnit } from '@/features/units/adapters/units.actions'
import { UnitFormDialog } from '@/features/units/ui/UnitFormDialog'
import type { WithCanDelete } from '@/shared/org/delete-guard'
import type { OrgOption } from '@/shared/org/org-context'
import { useCapability, useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import { Badge, Button, SettingsGroup, SettingsItem } from '@cbrl/design'
import Link from 'next/link'
import { useTransition } from 'react'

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
  orgs,
  canManage,
  canDelete,
}: {
  org: Org
  units: WithCanDelete<Unit>[]
  orgs: OrgOption[]
  canManage: boolean
  canDelete: boolean
}) {
  const { setActiveOrg } = useOrg()
  const otherOrgs = orgs.filter((o) => o.id !== org.id)
  const canAddUnit = useCapability('units.unlimited') || units.length === 0

  return (
    <div className="grid gap-8">
      <CompanyForm org={org} canManage={canManage} />

      <SettingsGroup
        title="Unidades"
        action={canManage ? <AddUnitAction canAddUnit={canAddUnit} /> : undefined}
      >
        {units.length === 0 ? (
          <SettingsItem
            label="Nenhuma unidade ainda."
            description="Crie a primeira para começar a atender."
          />
        ) : (
          <ul aria-label="Unidades do negócio">
            {units.map((unit) => (
              <UnitRow key={unit.id} unit={unit} canManage={canManage} canDelete={canDelete} />
            ))}
          </ul>
        )}
      </SettingsGroup>

      <SettingsGroup title="Outros negócios" action={canManage ? <NewOrgDialog /> : undefined}>
        {otherOrgs.length === 0 ? (
          <SettingsItem label="Você só tem este negócio." />
        ) : (
          otherOrgs.map((o) => <OtherOrgRow key={o.id} orgOption={o} onOpen={setActiveOrg} />)
        )}
      </SettingsGroup>
    </div>
  )
}

function AddUnitAction({ canAddUnit }: { canAddUnit: boolean }) {
  if (canAddUnit) return <UnitFormDialog />
  return (
    <Button asChild variant="secondary" size="sm">
      <Link href={toRoute('/settings/billing')}>Fazer upgrade para nova unidade</Link>
    </Button>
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
    <li>
      <SettingsItem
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
        <span className="flex items-center gap-2">
          <Badge variant="outline">{HOURS_MODE_LABELS[unit.agenda.mode]}</Badge>
          <Badge variant={formalized ? 'default' : 'secondary'}>
            {formalized ? 'Formalizada' : 'Informal'}
          </Badge>
          {canManage ? (
            <RowActions actions={actions} label={`Ações da unidade ${unit.name}`} />
          ) : null}
        </span>
      </SettingsItem>
    </li>
  )
}

function OtherOrgRow({
  orgOption,
  onOpen,
}: {
  orgOption: OrgOption
  onOpen: (orgId: string) => Promise<void>
}) {
  const [pending, startTransition] = useTransition()
  return (
    <SettingsItem
      label={
        <span className="flex items-center gap-2">
          <OrgAvatar orgId={orgOption.id} name={orgOption.name} size="sm" />
          {orgOption.name}
        </span>
      }
    >
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() => startTransition(() => void onOpen(orgOption.id))}
      >
        {pending ? 'Abrindo…' : 'Abrir'}
      </Button>
    </SettingsItem>
  )
}
