'use client'

import type { Role, Unit } from '@/domain'
import {
  Checkbox,
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  Switch,
} from '@cbrl/design'
import { useId } from 'react'

export function unitAccessCopy(role: Role): { legend: string; description: string } {
  if (role === 'member_operator') {
    return {
      legend: 'Atende em',
      description: 'O profissional aparece na agenda das unidades marcadas.',
    }
  }
  return {
    legend: 'Acesso às unidades',
    description: 'O membro só vê e opera as unidades marcadas.',
  }
}

export function UnitAccessField({
  role,
  units,
  allUnits,
  onAllUnitsChange,
  canGrantAll,
  selected,
  onToggle,
}: {
  role: Role
  units: readonly Unit[]
  allUnits: boolean
  onAllUnitsChange: (all: boolean) => void
  canGrantAll: boolean
  selected: ReadonlySet<string>
  onToggle: (unitId: string, checked: boolean) => void
}) {
  const ids = useId()
  const copy = unitAccessCopy(role)
  const showAll = canGrantAll

  return (
    <FieldSet>
      <FieldLegend variant="label">{copy.legend}</FieldLegend>
      <FieldDescription>{copy.description}</FieldDescription>
      {showAll ? (
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor={`${ids}-all`}>Todas as unidades</FieldLabel>
            <FieldDescription>Inclui as que forem criadas depois.</FieldDescription>
          </FieldContent>
          <Switch
            id={`${ids}-all`}
            name="allUnits"
            checked={allUnits}
            onCheckedChange={onAllUnitsChange}
          />
        </Field>
      ) : null}
      {allUnits && showAll ? null : (
        <>
          {units.map((u) => (
            <Field key={u.id} orientation="horizontal">
              <Checkbox
                id={`${ids}-${u.id}`}
                name="unitIds"
                value={u.id}
                checked={selected.has(u.id)}
                onCheckedChange={(checked) => onToggle(u.id, checked === true)}
              />
              <FieldLabel htmlFor={`${ids}-${u.id}`} className="font-normal">
                {u.name}
              </FieldLabel>
            </Field>
          ))}
          {selected.size === 0 ? <FieldError>Escolha ao menos uma unidade.</FieldError> : null}
        </>
      )}
    </FieldSet>
  )
}
