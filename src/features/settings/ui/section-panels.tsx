'use client'

import { BillingPanel } from '@/features/billing/ui/BillingPanel'
import { CompanyForm } from '@/features/company/ui/CompanyForm'
import { RolesSettings } from '@/features/roles/ui/RolesSettings'
import type {
  BillingSectionData,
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
  return (
    <BillingPanel
      tier={data.tier}
      status={data.status}
      billingCycle={data.billingCycle}
      unitQuantity={data.unitQuantity}
      unitCount={data.unitCount}
      billableUnitCount={data.billableUnitCount}
      orgName={data.orgName}
      currentPeriodEnd={data.currentPeriodEnd}
      cancelAtPeriodEnd={data.cancelAtPeriodEnd}
      hasStripeCustomer={data.hasStripeCustomer}
      canManageBilling={data.canManageBilling}
      paymentMethod={data.paymentMethod}
      invoices={data.invoices}
      billingPaused={data.billingPaused}
    />
  )
}
