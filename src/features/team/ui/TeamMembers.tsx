'use client'

import { BirthdayIndicator } from '@/components/BirthdayIndicator'
import {
  isOperational,
  roleLabel,
  type AccessKind,
  type CatalogServiceItem,
  type MemberOperation,
  type MemberServiceCommission,
  type MembershipStatus,
  type OperationalStatus,
} from '@/domain'
import type { OrgRole } from '@/features/roles/core/org-role'
import type { TeamEntry } from '@/features/team/core/team-view'
import { isBirthdayToday } from '@/shared/birthday'
import { useOrg } from '@/shared/org/org-context'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { Badge, SettingsGroup, SettingsItem } from '@cbrl/design'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { InviteRowActions } from './InviteRowActions'
import { MemberDialog, type MemberDialogMember } from './MemberDialog'
import { MemberRowActions } from './MemberRowActions'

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

function formatInviteDeadline(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(iso))
}

export function TeamMembers({
  entries,
  currentUserId,
  displayNameByUserId,
  birthDateByUserId,
  operationalByUserId,
  mobileByUserId,
  memberOperationByUserId,
  memberServiceCommissions,
  services,
  roles,
  roleIdByUserId,
  roleIdByInviteId,
  action,
}: {
  entries: TeamEntry[]
  currentUserId: string
  displayNameByUserId: Record<string, string>
  birthDateByUserId: Record<string, string>
  operationalByUserId: Record<string, OperationalStatus>
  mobileByUserId: Record<string, string>
  memberOperationByUserId: Record<string, MemberOperation>
  memberServiceCommissions: MemberServiceCommission[]
  services: CatalogServiceItem[]
  roles: OrgRole[]
  roleIdByUserId: Record<string, string>
  roleIdByInviteId: Record<string, string>
  action?: ReactNode
}) {
  const { units } = useOrg()
  const [editing, setEditing] = useState<MemberDialogMember | null>(null)
  const roleName = (roleId: string | undefined, fallback: AccessKind) =>
    roles.find((r) => r.id === roleId)?.name ?? roleLabel(fallback)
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
            const { invite, inviteeName, expired } = entry
            const phone = formatBrazilPhone(invite.mobile)
            const label = inviteeName ?? phone
            const validity = expired
              ? 'convite vencido'
              : `convite válido até ${formatInviteDeadline(invite.expiresAt)}`
            return (
              <SettingsItem
                key={`invite:${invite.id}`}
                as="li"
                label={label}
                description={[
                  roleName(roleIdByInviteId[invite.id], invite.accessKind),
                  inviteeName ? phone : null,
                  validity,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              >
                {expired ? (
                  <Badge variant="warning">Expirado</Badge>
                ) : (
                  <Badge variant="info">Pendente</Badge>
                )}
                <InviteRowActions inviteId={invite.id} label={label} phone={phone} />
              </SettingsItem>
            )
          }
          const { member } = entry
          const name = displayNameByUserId[member.userId] || member.userId
          const isSelf = member.userId === currentUserId
          const isOwner = member.accessKind === 'owner'
          const birthDate = birthDateByUserId[member.userId]
          const operational = operationalByUserId[member.userId]
          const incompleteProfile =
            member.accessKind === 'member_operator' &&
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
              description={`${roleName(roleIdByUserId[member.userId], member.accessKind)} · ${unitNames(member.accessUnitIds)}`}
            >
              {isOwner || isSelf ? null : (
                <Badge variant={STATUS_TONE[member.status]}>{STATUS_LABEL[member.status]}</Badge>
              )}
              {incompleteProfile ? <Badge variant="warning">Cadastro incompleto</Badge> : null}
              {isOwner || isSelf ? null : (
                <MemberRowActions
                  membership={member}
                  name={name}
                  onEdit={() =>
                    setEditing({
                      membership: member,
                      displayName: name,
                      mobile: mobileByUserId[member.userId] ?? null,
                      memberOperation: memberOperationByUserId[member.userId] ?? null,
                      serviceCommissions: memberServiceCommissions.filter(
                        (c) => c.userId === member.userId,
                      ),
                    })
                  }
                />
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
          roles={roles}
          roleId={roleIdByUserId[editing.membership.userId] ?? null}
        />
      ) : null}
    </>
  )
}
