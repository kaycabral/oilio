'use client'

import { BillingPanel } from '@/features/billing/ui/BillingPanel'
import { OrganizationsManager } from '@/features/company/ui/OrganizationsManager'
import type {
  BillingSectionData,
  NotificationsSectionData,
  OrganizationsSectionData,
  PrivacySectionData,
  TeamSectionData,
} from '@/features/settings/adapters/settings-loaders'
import { DeleteMyDataForm } from '@/features/settings/ui/DeleteMyDataForm'
import { EstablishmentErasureList } from '@/features/settings/ui/EstablishmentErasureList'
import { NotificationTemplatesForm } from '@/features/settings/ui/NotificationTemplatesForm'
import { InviteDialog } from '@/features/team/ui/InviteDialog'
import { TeamTable } from '@/features/team/ui/TeamTable'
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
  return (
    <OrganizationsManager
      org={data.org}
      units={data.units}
      canManage={data.canManage}
      canDelete={data.canDelete}
    />
  )
}

export function TeamPanel({ data }: { data: TeamSectionData }) {
  return (
    <SettingsGroup
      title="Membros"
      action={<InviteDialog orgId={data.orgId} baseUrl={data.baseUrl} />}
    >
      <TeamTable
        entries={data.entries}
        currentUserId={data.currentUserId}
        displayNameByUserId={data.displayNameByUserId}
        birthDateByUserId={data.birthDateByUserId}
        operationalByUserId={data.operationalByUserId}
      />
    </SettingsGroup>
  )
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
      orgName={data.orgName}
      currentPeriodEnd={data.currentPeriodEnd}
      cancelAtPeriodEnd={data.cancelAtPeriodEnd}
      hasStripeCustomer={data.hasStripeCustomer}
      canManageBilling={data.canManageBilling}
      paymentMethod={data.paymentMethod}
      invoices={data.invoices}
    />
  )
}
