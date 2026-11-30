'use client'

import { BirthdayIndicator } from '@/components/BirthdayIndicator'
import { isOperational, roleLabel, type MembershipStatus, type OperationalStatus } from '@/domain'
import type { TeamEntry } from '@/features/team/core/team-view'
import { isBirthdayToday } from '@/shared/birthday'
import { useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@cbrl/design'
import Link from 'next/link'
import type { ComponentProps } from 'react'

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

export function TeamTable({
  entries,
  currentUserId,
  displayNameByUserId,
  birthDateByUserId,
  operationalByUserId,
}: {
  entries: TeamEntry[]
  currentUserId: string
  displayNameByUserId: Record<string, string>
  birthDateByUserId: Record<string, string>
  operationalByUserId: Record<string, OperationalStatus>
}) {
  const { units } = useOrg()
  const unitName = (unitId: string | null) =>
    unitId ? (units.find((u) => u.id === unitId)?.name ?? '—') : 'Todas'

  return (
    <Table variant="settings" aria-label="Membros">
      <TableHeader>
        <TableRow>
          <TableHead>Nome</TableHead>
          <TableHead>Papel</TableHead>
          <TableHead>Unidade</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => {
          if (entry.kind === 'invite') {
            const { invite } = entry
            return (
              <TableRow key={`invite:${invite.id}`}>
                <TableCell>{formatBrazilPhone(invite.mobile)}</TableCell>
                <TableCell>{roleLabel(invite.role)}</TableCell>
                <TableCell>—</TableCell>
                <TableCell>
                  <Badge variant="info">Pendente</Badge>
                </TableCell>
              </TableRow>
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
            <TableRow key={`member:${member.id}`}>
              <TableCell>
                {isOwner ? name : <Link href={toRoute(`/team/${member.userId}`)}>{name}</Link>}
                {isSelf ? ' (você)' : null}
                {birthDate && isBirthdayToday(birthDate) ? <BirthdayIndicator /> : null}
              </TableCell>
              <TableCell>{roleLabel(member.role)}</TableCell>
              <TableCell>{unitName(member.rlsUnitScope)}</TableCell>
              <TableCell>
                {isOwner || isSelf ? null : (
                  <Badge variant={STATUS_TONE[member.status]}>{STATUS_LABEL[member.status]}</Badge>
                )}
                {incompleteProfile ? <Badge variant="warning">Cadastro incompleto</Badge> : null}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
