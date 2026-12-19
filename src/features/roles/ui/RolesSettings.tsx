'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import type { RolesSnapshot, RoleWithMembers } from '@/features/roles/adapters/load-roles'
import { deleteRole, duplicateRole, restoreRole } from '@/features/roles/adapters/roles.actions'
import {
  memberCountLabel,
  PERMISSION_KEYS,
  roleSummary,
  roleTag,
  type RoleTag,
} from '@/features/roles/core/org-role'
import { RoleEditorDialog } from '@/features/roles/ui/RoleEditorDialog'
import {
  AppBarActions,
  AppBarButton,
  Badge,
  Button,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'
import { Copy, Pencil, Plus, RotateCcw } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition, type ComponentProps } from 'react'
import { toast } from 'sonner'

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>['variant']>

const TAG_VARIANT: Record<RoleTag, BadgeVariant> = {
  Fixo: 'secondary',
  Padrão: 'outline',
  Criado: 'info',
}

type Editing = { role: RoleWithMembers | null }

export function RolesSettings({
  data,
  onChanged,
}: {
  data: RolesSnapshot
  onChanged?: () => void
}) {
  const router = useRouter()
  const refresh = () => {
    router.refresh()
    onChanged?.()
  }
  const [editing, setEditing] = useState<Editing | null>(null)
  const [, startTransition] = useTransition()

  function run(work: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    startTransition(async () => {
      const res = await work()
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success(done)
      refresh()
    })
  }

  function actionsFor(role: RoleWithMembers): RowAction[] {
    const actions: RowAction[] = [
      {
        kind: 'button',
        label: 'Editar',
        icon: <Pencil />,
        onClick: () => setEditing({ role }),
      },
      {
        kind: 'button',
        label: 'Duplicar',
        icon: <Copy />,
        onClick: () => run(() => duplicateRole(role.id), 'Cargo duplicado'),
      },
    ]
    if (role.baseKey !== null) {
      actions.push({
        kind: 'button',
        label: 'Restaurar padrão',
        icon: <RotateCcw />,
        onClick: () => run(() => restoreRole(role.id), 'Cargo restaurado'),
      })
    } else {
      const inUse = role.memberNames.length > 0
      actions.push({
        kind: 'delete',
        action: () => deleteRole(role.id),
        title: `Excluir "${role.name}"?`,
        description: 'O cargo deixa de existir. Esta ação não pode ser desfeita.',
        disabled: inUse,
        disabledReason: inUse ? 'Mude o cargo dos membros antes de excluir' : undefined,
        onDeleted: refresh,
      })
    }
    return actions
  }

  return (
    <>
      <SettingsGroup
        title="Cargos"
        listLabel="Cargos"
        action={
          <>
            <Button
              variant="default"
              size="sm"
              className="max-md:hidden"
              onClick={() => setEditing({ role: null })}
            >
              <Plus aria-hidden="true" />
              Novo cargo
            </Button>
            <AppBarActions>
              <AppBarButton aria-label="Novo cargo" onClick={() => setEditing({ role: null })}>
                <Plus aria-hidden="true" />
              </AppBarButton>
            </AppBarActions>
          </>
        }
      >
        <SettingsItem
          as="li"
          label={
            <span className="flex items-center gap-2">
              Dono
              <Badge variant={TAG_VARIANT[roleTag(null)]}>{roleTag(null)}</Badge>
            </span>
          }
          description={`Acesso total, não editável. ${memberCountLabel(data.ownerCount)} · ${PERMISSION_KEYS.length} de ${PERMISSION_KEYS.length}`}
        />
        {data.roles.map((role) => {
          const tag = roleTag(role)
          return (
            <SettingsItem
              key={role.id}
              as="li"
              label={
                <span className="flex items-center gap-2">
                  {role.name}
                  <Badge variant={TAG_VARIANT[tag]}>{tag}</Badge>
                </span>
              }
              description={[
                role.description,
                roleSummary(role.permissions, role.memberNames.length),
              ]
                .filter(Boolean)
                .join(' · ')}
            >
              <RowActions actions={actionsFor(role)} label={`Ações de ${role.name}`} />
            </SettingsItem>
          )
        })}
      </SettingsGroup>
      {editing ? (
        <RoleEditorDialog
          key={editing.role?.id ?? 'new'}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
          role={editing.role}
          roles={data.roles}
          onSaved={refresh}
        />
      ) : null}
    </>
  )
}
