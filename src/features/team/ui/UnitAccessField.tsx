'use client'

import { MultiSelect } from '@/components/MultiSelect'
import type { Role, Unit } from '@/domain'
import { Field, FieldDescription, FieldError, FieldLabel } from '@cbrl/design'
import { useId } from 'react'

export function unitAccessCopy(role: Role): { label: string; description: string } {
  if (role === 'member_operator') {
    return {
      label: 'Atende em',
      description: 'O profissional aparece na agenda das unidades escolhidas.',
    }
  }
  return {
    label: 'Acesso às unidades',
    description: 'O membro só vê e opera as unidades escolhidas.',
  }
}

export function UnitAccessField({
  role,
  units,
  allUnits,
  onAllUnitsChange,
  canGrantAll,
  selected,
  onSelectedChange,
}: {
  role: Role
  units: readonly Unit[]
  allUnits: boolean
  onAllUnitsChange: (all: boolean) => void
  canGrantAll: boolean
  selected: ReadonlySet<string>
  onSelectedChange: (next: Set<string>) => void
}) {
  const id = useId()
  const copy = unitAccessCopy(role)
  const empty = !allUnits && selected.size === 0

  return (
    <Field>
      <FieldLabel htmlFor={id}>{copy.label}</FieldLabel>
      <MultiSelect
        id={id}
        options={units.map((u) => ({ value: u.id, label: u.name }))}
        selected={selected}
        onSelectedChange={onSelectedChange}
        all={canGrantAll && allUnits}
        onAllChange={canGrantAll ? onAllUnitsChange : null}
        allLabel="Todas as unidades"
        placeholder="Escolha as unidades"
        searchPlaceholder="Buscar unidade"
        emptyText="Nenhuma unidade encontrada."
        countLabel={(n) => `${n} unidades`}
        invalid={empty}
      />
      <FieldDescription>
        {canGrantAll && allUnits ? 'Inclui as unidades criadas depois.' : copy.description}
      </FieldDescription>
      {empty ? <FieldError>Escolha ao menos uma unidade.</FieldError> : null}
    </Field>
  )
}
