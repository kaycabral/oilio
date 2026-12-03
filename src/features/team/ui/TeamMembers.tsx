'use client'

import { BirthdayIndicator } from '@/components/BirthdayIndicator'
import {
  isOperational,
  roleLabel,
  type CatalogServiceItem,
  type MemberOperation,
  type MembershipStatus,
  type OperationalStatus,
} from '@/domain'
import type { TeamEntry } from '@/features/team/core/team-view'
import { isBirthdayToday } from '@/shared/birthday'
import { useOrg } from '@/shared/org/org-context'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { Badge, Button, SettingsGroup, SettingsItem } from '@cbrl/design'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { MemberDialog, type MemberDialogMember } from './MemberDialog'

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
  mobileByUserId,
  memberOperationByUserId,
  services,
  action,
}: {
  entries: TeamEntry[]
  currentUserId: string
  displayNameByUserId: Record<string, string>
  birthDateByUserId: Record<string, string>
  operationalByUserId: Record<string, OperationalStatus>
  mobileByUserId: Record<string, string>
  memberOperationByUserId: Record<string, MemberOperation>
  services: CatalogServiceItem[]
  action?: ReactNode
}) {
  const { units } = useOrg()
  const [editing, setEditing] = useState<MemberDialogMember | null>(null)
  const unitNames = (unitIds: string[] | null) =>
    unitIds === null
      ? 'Todas as unidades'
      : units
          .filter((u) => unitIds.includes(u.id))
          .map((u) => u.name)
          .join(', ') || '—'

  return (
    <>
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
                  {name}
                  {isSelf ? ' (você)' : null}
                  {birthDate && isBirthdayToday(birthDate) ? <BirthdayIndicator /> : null}
                </>
              }
              description={`${roleLabel(member.role)} · ${unitNames(member.accessUnitIds)}`}
            >
              {isOwner || isSelf ? null : (
                <Badge variant={STATUS_TONE[member.status]}>{STATUS_LABEL[member.status]}</Badge>
              )}
              {incompleteProfile ? <Badge variant="warning">Cadastro incompleto</Badge> : null}
              {isOwner || isSelf ? null : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Editar ${name}`}
                  onClick={() =>
                    setEditing({
                      membership: member,
                      displayName: name,
                      mobile: mobileByUserId[member.userId] ?? null,
                      memberOperation: memberOperationByUserId[member.userId] ?? null,
                    })
                  }
                >
                  Editar
                </Button>
              )}
            </SettingsItem>
          )
        })}
      </SettingsGroup>
      {editing ? (
        <MemberDialog
          key={editing.membership.id}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
          member={editing}
          services={services}
        />
      ) : null}
    </>
  )
}
