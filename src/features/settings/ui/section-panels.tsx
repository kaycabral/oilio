'use client'

import { BillingPanel } from '@/features/billing/ui/BillingPanel'
import { CompanyForm } from '@/features/company/ui/CompanyForm'
import { ImportPanel as DataImportPanel } from '@/features/data-import/ui/ImportPanel'
import { FiscalSettingsPanel } from '@/features/fiscal/ui/FiscalSettingsPanel'
import { RolesSettings } from '@/features/roles/ui/RolesSettings'
import type {
  BillingSectionData,
  FiscalSectionData,
  ImportSectionData,
  NotificationsSectionData,
  OrganizationsSectionData,
  PrivacySectionData,
  TeamSectionData,
} from '@/features/settings/adapters/settings-loaders'
import type { TeamTab } from '@/features/settings/core/settings-sections'
import { DeleteMyDataForm } from '@/features/settings/ui/DeleteMyDataForm'
import { EstablishmentErasureList } from '@/features/settings/ui/EstablishmentErasureList'
import { NotificationTemplatesForm } from '@/features/settings/ui/NotificationTemplatesForm'
import { useSettingsReload } from '@/features/settings/ui/settings-modal-context'
import { InviteDialog } from '@/features/team/ui/InviteDialog'
import { TeamMembers } from '@/features/team/ui/TeamMembers'
import { useOrg } from '@/shared/org/org-context'
import {
  SettingsGroup,
  SettingsStack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@cbrl/design'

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

export function TeamPanel({
  data,
  tab,
  onTabChange,
}: {
  data: TeamSectionData
  tab: TeamTab
  onTabChange: (tab: TeamTab) => void
}) {
  const reload = useSettingsReload()
  const { team } = data
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => onTabChange(value === 'roles' ? 'roles' : 'members')}
      className="gap-6"
    >
      <TabsList>
        <TabsTrigger value="members">Equipe</TabsTrigger>
        <TabsTrigger value="roles">Cargos</TabsTrigger>
      </TabsList>
      <TabsContent value="members">
        <SettingsStack>
          <TeamMembers
            action={<InviteDialog roles={team.roles} />}
            entries={team.entries}
            currentUserId={team.currentUserId}
            displayNameByUserId={team.displayNameByUserId}
            birthDateByUserId={team.birthDateByUserId}
            operationalByUserId={team.operationalByUserId}
            mobileByUserId={team.mobileByUserId}
            memberOperationByUserId={team.memberOperationByUserId}
            memberServiceCommissions={team.memberServiceCommissions}
            services={team.services}
            roles={team.roles}
            roleIdByUserId={team.roleIdByUserId}
            roleIdByInviteId={team.roleIdByInviteId}
          />
        </SettingsStack>
      </TabsContent>
      <TabsContent value="roles">
        <SettingsStack>
          <RolesSettings data={data.roles} onChanged={reload ?? undefined} />
        </SettingsStack>
      </TabsContent>
    </Tabs>
  )
}

export function FiscalPanel({ data }: { data: FiscalSectionData }) {
  const reload = useSettingsReload()
  const { org } = useOrg()
  return (
    <FiscalSettingsPanel
      data={data}
      onChanged={reload ?? noop}
      receiptLogo={{
        orgName: org.name,
        receiptLogoUrl: org.branding.receiptLogoUrl,
        publicLogoUrl: org.branding.logoUrl,
      }}
    />
  )
}

function noop() {}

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
