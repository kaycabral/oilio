'use client'

import { BirthdayIndicator } from '@/components/BirthdayIndicator'
import { isOperational, roleLabel, type MembershipStatus, type OperationalStatus } from '@/domain'
import type { TeamEntry } from '@/features/team/core/team-view'
import { isBirthdayToday } from '@/shared/birthday'
import { useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { Badge, SettingsGroup, SettingsItem } from '@cbrl/design'
import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

const STATUS_LABEL: Record<MembershipStatus, string> = {
  active: 'Ativo',
  invited: 'Convidado',
  suspended: 'Suspenso',
  revoked: 'Revogado',
}

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>['variant']>

const STATUS_TONE: Record<MembershipStatus, BadgeVariant> = {
  active: 'success',
  invited: 'info',
  suspended: 'warning',
  revoked: 'destructive',
}

export function TeamMembers({
  entries,
  currentUserId,
  displayNameByUserId,
  birthDateByUserId,
  operationalByUserId,
  action,
}: {
  entries: TeamEntry[]
  currentUserId: string
  displayNameByUserId: Record<string, string>
  birthDateByUserId: Record<string, string>
  operationalByUserId: Record<string, OperationalStatus>
  action?: ReactNode
}) {
  const { units } = useOrg()
  const unitName = (unitId: string | null) =>
    unitId ? (units.find((u) => u.id === unitId)?.name ?? '—') : 'Todas'

  return (
    <SettingsGroup title="Membros" action={action} listLabel="Membros">
      {entries.map((entry) => {
        if (entry.kind === 'invite') {
          const { invite } = entry
          return (
            <SettingsItem
              key={`invite:${invite.id}`}
              as="li"
              label={formatBrazilPhone(invite.mobile)}
              description={roleLabel(invite.role)}
            >
              <Badge variant="info">Pendente</Badge>
            </SettingsItem>
          )
        }
        const { member } = entry
        const name = displayNameByUserId[member.userId] || member.userId
        const isSelf = member.userId === currentUserId
        const isOwner = member.role === 'owner'
        const birthDate = birthDateByUserId[member.userId]
        const operational = operationalByUserId[member.userId]
        const incompleteProfile =
          member.role === 'member_operator' &&
          operational !== undefined &&
          !isOperational(operational)
        return (
          <SettingsItem
            key={`member:${member.id}`}
            as="li"
            label={
              <>
                {isOwner ? name : <Link href={toRoute(`/team/${member.userId}`)}>{name}</Link>}
                {isSelf ? ' (você)' : null}
                {birthDate && isBirthdayToday(birthDate) ? <BirthdayIndicator /> : null}
              </>
            }
            description={`${roleLabel(member.role)} · ${unitName(member.rlsUnitScope)}`}
          >
            {isOwner || isSelf ? null : (
              <Badge variant={STATUS_TONE[member.status]}>{STATUS_LABEL[member.status]}</Badge>
            )}
            {incompleteProfile ? <Badge variant="warning">Cadastro incompleto</Badge> : null}
          </SettingsItem>
        )
      })}
    </SettingsGroup>
  )
}
