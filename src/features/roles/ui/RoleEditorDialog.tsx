'use client'

import { orgOffersPlans, type MembershipPermissions } from '@/domain'
import type { RoleWithMembers } from '@/features/roles/adapters/load-roles'
import { createRole, updateRole } from '@/features/roles/adapters/roles.actions'
import {
  applyToggle,
  impactWarning,
  isToggleOn,
  PERMISSION_KEYS,
  permissionGroupsFor,
  ROLE_DESCRIPTION_MAX,
  ROLE_NAME_MAX,
} from '@/features/roles/core/org-role'
import { useOrg } from '@/shared/org/org-context'
import {
  Banner,
  CreateDialog,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsGroup,
  SettingsItem,
  Switch,
  Textarea,
} from '@cbrl/design'
import { useId, useState } from 'react'
import { toast } from 'sonner'

const BLANK = 'blank'

function blankPermissions(): MembershipPermissions {
  return {
    canHaveAgenda: false,
    canManageOwnAgenda: false,
    canCreateAppointment: false,
    canCancelAppointment: false,
    canManageCustomers: false,
    canManageOperators: false,
    canManageCatalog: false,
    canViewFinancials: false,
    canManagePlans: false,
    canManageSubscriptions: false,
    canManageBilling: false,
    canCharge: false,
    canVoidSales: false,
    canBeBooked: false,
    canEarnCommission: false,
  }
}

function samePermissions(a: MembershipPermissions, b: MembershipPermissions): boolean {
  return PERMISSION_KEYS.every((key) => a[key] === b[key])
}

export function RoleEditorDialog({
  open,
  onOpenChange,
  role,
  roles,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  role: RoleWithMembers | null
  roles: RoleWithMembers[]
  onSaved: () => void
}) {
  const { units } = useOrg()
  const permissionGroups = permissionGroupsFor(orgOffersPlans(units))
  const nameId = useId()
  const descriptionId = useId()
  const startId = useId()
  const [name, setName] = useState(role?.name ?? '')
  const [startFrom, setStartFrom] = useState(BLANK)
  const [permissions, setPermissions] = useState<MembershipPermissions>(
    role?.permissions ?? blankPermissions(),
  )
  const [error, setError] = useState<string | null>(null)

  const changed = role !== null && !samePermissions(role.permissions, permissions)
  const warning = changed ? impactWarning(role.memberNames) : null

  function chooseStart(id: string): void {
    setStartFrom(id)
    const source = roles.find((r) => r.id === id)
    setPermissions(source ? source.permissions : blankPermissions())
  }

  async function onSubmit(data: FormData): Promise<void> {
    setError(null)
    data.delete('permissions')
    for (const key of PERMISSION_KEYS) if (permissions[key]) data.append('permissions', key)
    const res = role ? await updateRole(role.id, data) : await createRole(data)
    if (!res.ok) {
      setError(res.error)
      return
    }
    toast.success(role ? 'Cargo atualizado' : 'Cargo criado')
    onOpenChange(false)
    onSaved()
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title={role ? `Editar ${role.name}` : 'Novo cargo'}
      onSubmit={onSubmit}
      canSubmit={name.trim().length > 0}
      submitLabel={role ? 'Salvar' : 'Criar'}
    >
      <Field>
        <FieldLabel htmlFor={nameId} required>
          Nome
        </FieldLabel>
        <Input
          id={nameId}
          name="name"
          autoComplete="off"
          placeholder="Ex.: Caixa"
          required
          maxLength={ROLE_NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={descriptionId}>Descrição</FieldLabel>
        <Textarea
          autoComplete="off"
          id={descriptionId}
          name="description"
          rows={2}
          maxLength={ROLE_DESCRIPTION_MAX}
          placeholder="Opcional: o que este cargo faz"
          defaultValue={role?.description ?? ''}
        />
      </Field>

      {role === null ? (
        <Field>
          <FieldLabel htmlFor={startId}>Começar a partir de</FieldLabel>
          <Select value={startFrom} onValueChange={chooseStart}>
            <SelectTrigger id={startId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={BLANK}>Nenhuma permissão</SelectItem>
              {roles.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {permissionGroups.map((group) => (
        <SettingsGroup key={group.title} title={group.title}>
          {group.toggles.map((toggle) => {
            const id = `${startId}-${toggle.id}`
            return (
              <SettingsItem
                key={toggle.id}
                label={toggle.label}
                info={toggle.description}
                htmlFor={id}
              >
                <Switch
                  id={id}
                  checked={isToggleOn(permissions, toggle)}
                  onCheckedChange={(on) => setPermissions((p) => applyToggle(p, toggle, on))}
                />
              </SettingsItem>
            )
          })}
        </SettingsGroup>
      ))}

      {warning ? <Banner tone="warning">{warning}</Banner> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </CreateDialog>
  )
}
