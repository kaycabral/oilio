'use client'

import { BillingPanel } from '@/features/billing/ui/BillingPanel'
import { CompanyForm } from '@/features/company/ui/CompanyForm'
import { ImportPanel as DataImportPanel } from '@/features/data-import/ui/ImportPanel'
import { RolesSettings } from '@/features/roles/ui/RolesSettings'
import type {
  BillingSectionData,
  ImportSectionData,
  NotificationsSectionData,
  OrganizationsSectionData,
  PrivacySectionData,
  RolesSectionData,
  TeamSectionData,
} from '@/features/settings/adapters/settings-loaders'
import { DeleteMyDataForm } from '@/features/settings/ui/DeleteMyDataForm'
import { EstablishmentErasureList } from '@/features/settings/ui/EstablishmentErasureList'
import { NotificationTemplatesForm } from '@/features/settings/ui/NotificationTemplatesForm'
import { useSettingsReload } from '@/features/settings/ui/settings-modal-context'
import { InviteDialog } from '@/features/team/ui/InviteDialog'
import { TeamMembers } from '@/features/team/ui/TeamMembers'
import { SettingsGroup } from '@cbrl/design'

export function PrivacyPanel({ data }: { data: PrivacySectionData }) {
  return (
    <>
      <EstablishmentErasureList establishments={data.establishments} />

      <SettingsGroup title="Excluir minha conta inteira">
        <DeleteMyDataForm />
      </SettingsGroup>
    </>
  )
}

export function OrganizationsPanel({ data }: { data: OrganizationsSectionData }) {
  return <CompanyForm org={data.org} canManage={data.canManage} />
}

export function TeamPanel({ data }: { data: TeamSectionData }) {
  return (
    <TeamMembers
      action={<InviteDialog roles={data.roles} />}
      entries={data.entries}
      currentUserId={data.currentUserId}
      displayNameByUserId={data.displayNameByUserId}
      birthDateByUserId={data.birthDateByUserId}
      operationalByUserId={data.operationalByUserId}
      mobileByUserId={data.mobileByUserId}
      memberOperationByUserId={data.memberOperationByUserId}
      memberServiceCommissions={data.memberServiceCommissions}
      services={data.services}
      roles={data.roles}
      roleIdByUserId={data.roleIdByUserId}
      roleIdByInviteId={data.roleIdByInviteId}
    />
  )
}

export function RolesPanel({ data }: { data: RolesSectionData }) {
  const reload = useSettingsReload()
  return <RolesSettings data={data} onChanged={reload ?? undefined} />
}

export function NotificationsPanel({ data }: { data: NotificationsSectionData }) {
  return <NotificationTemplatesForm templates={data.templates} canManage={data.canManage} />
}

export function BillingPanelSection({ data }: { data: BillingSectionData }) {
  return <BillingPanel {...data} />
}

export function ImportPanel({ data }: { data: ImportSectionData }) {
  const reload = useSettingsReload()
  return <DataImportPanel history={data.history} open={data.open} onChanged={reload ?? undefined} />
}
