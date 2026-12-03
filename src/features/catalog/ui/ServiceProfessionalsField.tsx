'use client'

import { MultiSelect } from '@/components/MultiSelect'
import type { MemberOperation } from '@/domain'
import { Field, FieldDescription, FieldLabel } from '@cbrl/design'
import { useId } from 'react'

export function eligibleProfessionals(
  memberOperations: readonly MemberOperation[],
  unitIds: ReadonlySet<string>,
): MemberOperation[] {
  return memberOperations.filter((p) => (p.unitIds ?? []).some((u) => unitIds.has(u)))
}

export function ServiceProfessionalsField({
  memberOperations,
  unitIds,
  selected,
  onChange,
}: {
  memberOperations: readonly MemberOperation[]
  unitIds: ReadonlySet<string>
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
}) {
  const id = useId()
  const eligible = eligibleProfessionals(memberOperations, unitIds)
  const marker = <input type="hidden" name="memberOperationsField" value="on" />

  if (eligible.length === 0) {
    return (
      <Field>
        {marker}
        <FieldLabel>Profissionais que executam</FieldLabel>
        <FieldDescription>
          {memberOperations.length === 0
            ? 'Nenhum profissional na equipe ainda. Convide em Profissionais.'
            : 'Nenhum profissional atende nas unidades escolhidas.'}
        </FieldDescription>
      </Field>
    )
  }

  return (
    <Field>
      {marker}
      {eligible
        .filter((p) => selected.has(p.id))
        .map((p) => (
          <input key={p.id} type="hidden" name="memberOperationIds" value={p.id} />
        ))}
      <FieldLabel htmlFor={id}>Profissionais que executam</FieldLabel>
      <MultiSelect
        id={id}
        options={eligible.map((p) => ({ value: p.id, label: p.name }))}
        selected={selected}
        onSelectedChange={onChange}
        all={false}
        onAllChange={null}
        allLabel="Todos os profissionais"
        placeholder="Nenhum profissional"
        countLabel={(n) =>
          n === eligible.length
            ? `Todos os profissionais (${n})`
            : `${n} de ${eligible.length} profissionais`
        }
      />
      <FieldDescription>Quem pode ser agendado para este serviço.</FieldDescription>
    </Field>
  )
}
