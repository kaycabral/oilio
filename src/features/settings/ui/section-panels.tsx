'use client'

import { BillingPanel } from '@/features/billing/ui/BillingPanel'
import { OrganizationsManager } from '@/features/company/ui/OrganizationsManager'
import type {
  BillingSectionData,
  NotificationsSectionData,
  OrganizationsSectionData,
  PrivacySectionData,
  ProfileSectionData,
  TeamSectionData,
} from '@/features/settings/adapters/settings-loaders'
import { DeleteMyDataForm } from '@/features/settings/ui/DeleteMyDataForm'
import { EditProfileForm } from '@/features/settings/ui/EditProfileForm'
import { EstablishmentErasureList } from '@/features/settings/ui/EstablishmentErasureList'
import { NotificationTemplatesForm } from '@/features/settings/ui/NotificationTemplatesForm'
import { filterTeamEntries, type TeamViewFilter } from '@/features/team/core/team-view'
import { InviteDialog } from '@/features/team/ui/InviteDialog'
import { TeamList } from '@/features/team/ui/TeamList'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@cbrl/design'
import { useState } from 'react'

export function ProfilePanel({ data }: { data: ProfileSectionData }) {
  return (
    <Card>
      <CardContent>
        <EditProfileForm
          defaultName={data.defaultName}
          defaultMobile={data.defaultMobile}
          defaultBirthDate={data.defaultBirthDate}
        />
      </CardContent>
    </Card>
  )
}

export function PrivacyPanel({ data }: { data: PrivacySectionData }) {
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2>Estabelecimentos onde você é cliente</h2>
          </CardTitle>
          <CardDescription>
            Você pode excluir seus dados de um estabelecimento específico (mantendo sua conta nos
            demais) ou excluir sua conta inteira de uma vez.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EstablishmentErasureList establishments={data.establishments} />
        </CardContent>
      </Card>

      <Card className="ring-destructive/30">
        <CardHeader>
          <CardTitle asChild className="text-destructive">
            <h2>Excluir minha conta inteira</h2>
          </CardTitle>
          <CardDescription>
            Seus dados pessoais (nome, WhatsApp, e-mail, data de nascimento) serão{' '}
            <strong>anonimizados de forma irreversível</strong> em todos os estabelecimentos. Seu
            histórico (vendas, comissões, agendamentos) é mantido por obrigação legal, mas passa a
            aparecer com um rótulo neutro. Esta ação não pode ser desfeita.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteMyDataForm />
        </CardContent>
      </Card>
    </div>
  )
}

export function OrganizationsPanel({ data }: { data: OrganizationsSectionData }) {
  return (
    <OrganizationsManager
      org={data.org}
      units={data.units}
      orgs={data.orgs}
      canManage={data.canManage}
      canDelete={data.canDelete}
    />
  )
}

export function TeamPanel({ data }: { data: TeamSectionData }) {
  const [query, setQuery] = useState('')
  const [view, setView] = useState<TeamViewFilter>('all')
  const entries = filterTeamEntries(data.entries, data.displayNameByUserId, { query, view })
  return (
    <TeamList
      entries={entries}
      header={
        <div className="flex justify-end">
          <InviteDialog orgId={data.orgId} baseUrl={data.baseUrl} />
        </div>
      }
      currentUserId={data.currentUserId}
      canManage
      viewFilter={view}
      pendingCount={data.pendingCount}
      searchQuery={query}
      isFiltered={data.entries.length > 0 && entries.length === 0}
      displayNameByUserId={data.displayNameByUserId}
      mobileByUserId={data.mobileByUserId}
      birthDateByUserId={data.birthDateByUserId}
      operationalByUserId={data.operationalByUserId}
      onSearch={setQuery}
      onViewChange={setView}
    />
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
