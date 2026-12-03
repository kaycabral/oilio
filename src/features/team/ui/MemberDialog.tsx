'use client'

import { type CatalogServiceItem, type MemberOperation, type Membership, type Role } from '@/domain'
import { saveMember } from '@/features/team/adapters/team.actions'
import { toggleInSet } from '@/features/team/core/member-dialog'
import {
  computeEligibleServices,
  type CommissionKind,
  type TaxKind,
} from '@/features/team/core/member-form'
import { useOrg } from '@/shared/org/org-context'
import { formatBrazilPhone } from '@cbrl/br/phone'
import {
  CreateDialog,
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { MemberStatusActions } from './MemberStatusActions'
import { ProfessionalFields } from './ProfessionalFields'
import { RolePicker } from './RolePicker'
import { UnitAccessField } from './UnitAccessField'

export type MemberDialogMember = {
  membership: Membership
  displayName: string
  mobile: string | null
  memberOperation: MemberOperation | null
}

export function MemberDialog({
  open,
  onOpenChange,
  member,
  services,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: MemberDialogMember
  services: CatalogServiceItem[]
}) {
  const router = useRouter()
  const { units, membership: viewer } = useOrg()
  const { membership, memberOperation } = member
  const viewerUnitIds = units.map((u) => u.id)
  const access = membership.accessUnitIds
  const canGrantAll = viewer.accessUnitIds === null
  const lockedAllUnits = !canGrantAll && access === null
  const hiddenUnitIds = (access ?? []).filter((id) => !viewerUnitIds.includes(id))

  const [role, setRole] = useState<Role>(membership.role)
  const [allUnits, setAllUnits] = useState(access === null)
  const [unitIds, setUnitIds] = useState(() => new Set(access ?? viewerUnitIds))
  const [catalogServiceIds, setCatalogServiceIds] = useState(
    () => new Set(memberOperation?.catalogServiceIds ?? []),
  )
  const [commissionKind, setCommissionKind] = useState<CommissionKind>(
    memberOperation?.defaultCommission?.kind ?? 'none',
  )
  const [taxKind, setTaxKind] = useState<TaxKind>(memberOperation?.taxIdentity?.kind ?? 'none')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const grantsAll = allUnits || lockedAllUnits
  const actingUnitIds = new Set(grantsAll ? viewerUnitIds : [...unitIds, ...hiddenUnitIds])
  const eligibleServices = computeEligibleServices(services, actingUnitIds)

  function close(): void {
    onOpenChange(false)
    router.refresh()
  }

  function run(work: () => Promise<void>): void {
    setError(null)
    startTransition(work)
  }

  function onSubmit(data: FormData): void {
    data.set('targetUserId', membership.userId)
    data.set('role', role)
    data.delete('allUnits')
    if (grantsAll) data.set('allUnits', 'on')
    for (const id of hiddenUnitIds) data.append('unitIds', id)
    data.delete('catalogServiceIds')
    for (const s of eligibleServices) {
      if (catalogServiceIds.has(s.id)) data.append('catalogServiceIds', s.id)
    }
    run(async () => {
      const res = await saveMember(data)
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success('Membro atualizado')
      close()
    })
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title={member.displayName}
      description={member.mobile ? formatBrazilPhone(member.mobile) : 'Sem WhatsApp cadastrado'}
      onSubmit={onSubmit}
      canSubmit={grantsAll || unitIds.size > 0}
      pending={pending}
      submitLabel="Salvar"
    >
      <RolePicker value={role} onValueChange={setRole} />

      {lockedAllUnits ? (
        <FieldSet>
          <FieldLegend variant="label">Unidades</FieldLegend>
          <FieldDescription>Acessa todas as unidades.</FieldDescription>
        </FieldSet>
      ) : (
        <UnitAccessField
          role={role}
          units={units}
          allUnits={allUnits}
          onAllUnitsChange={setAllUnits}
          canGrantAll={canGrantAll}
          selected={unitIds}
          onToggle={(id, checked) => setUnitIds((prev) => toggleInSet(prev, id, checked))}
        />
      )}

      {role === 'member_operator' ? (
        <ProfessionalFields
          services={eligibleServices}
          selectedServices={catalogServiceIds}
          onServicesChange={setCatalogServiceIds}
          commissionKind={commissionKind}
          onCommissionKindChange={setCommissionKind}
          taxKind={taxKind}
          onTaxKindChange={setTaxKind}
          memberOperation={memberOperation}
          blocksHref={memberOperation ? `/team/${membership.userId}` : null}
        />
      ) : null}

      {error ? <FieldError>{error}</FieldError> : null}

      <FieldSeparator />
      <MemberStatusActions
        membership={membership}
        name={member.displayName}
        disabled={pending}
        onError={setError}
        onDone={close}
        run={run}
      />
    </CreateDialog>
  )
}
