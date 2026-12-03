'use client'

import { roleDescription, type Role } from '@/domain'
import { ROLE_OPTIONS } from '@/features/team/core/member-form'
import { FieldLegend, FieldSet, RadioCard, RadioCardGroup } from '@cbrl/design'
import { Headset, Scissors, ShieldCheck } from 'lucide-react'

const ROLE_ICON: Partial<Record<Role, React.ReactNode>> = {
  member_operator: <Scissors aria-hidden="true" />,
  receptionist: <Headset aria-hidden="true" />,
  manager: <ShieldCheck aria-hidden="true" />,
}

export function RolePicker({
  value,
  onValueChange,
}: {
  value: Role | ''
  onValueChange: (role: Role) => void
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Papel</FieldLegend>
      <RadioCardGroup
        name="role"
        value={value || undefined}
        onValueChange={(next) => {
          const option = ROLE_OPTIONS.find((o) => o.value === next)
          if (option) onValueChange(option.value)
        }}
      >
        {ROLE_OPTIONS.map((o) => (
          <RadioCard
            key={o.value}
            value={o.value}
            icon={ROLE_ICON[o.value]}
            title={o.label}
            description={roleDescription(o.value)}
          />
        ))}
      </RadioCardGroup>
    </FieldSet>
  )
}
