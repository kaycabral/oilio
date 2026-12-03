'use client'

import { roleDescription } from '@/domain'
import {
  grantedCount,
  PERMISSION_KEYS,
  roleKindOf,
  type OrgRole,
} from '@/features/roles/core/org-role'
import { FieldLegend, FieldSet, RadioCard, RadioCardGroup } from '@cbrl/design'
import { Headset, Scissors, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'

const KIND_ICON: Record<ReturnType<typeof roleKindOf>, ReactNode> = {
  member_operator: <Scissors aria-hidden="true" />,
  receptionist: <Headset aria-hidden="true" />,
  manager: <ShieldCheck aria-hidden="true" />,
}

function describeRole(role: OrgRole): string {
  if (role.description) return role.description
  if (role.baseKey) return roleDescription(role.baseKey)
  return `${grantedCount(role.permissions)} de ${PERMISSION_KEYS.length} permissões`
}

export function RolePicker({
  roles,
  value,
  onValueChange,
}: {
  roles: OrgRole[]
  value: string
  onValueChange: (roleId: string) => void
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Cargo</FieldLegend>
      <RadioCardGroup
        name="roleId"
        value={value || undefined}
        onValueChange={(next) => {
          if (roles.some((r) => r.id === next)) onValueChange(next)
        }}
      >
        {roles.map((role) => (
          <RadioCard
            key={role.id}
            value={role.id}
            icon={KIND_ICON[roleKindOf(role.permissions)]}
            title={role.name}
            description={describeRole(role)}
          />
        ))}
      </RadioCardGroup>
    </FieldSet>
  )
}
