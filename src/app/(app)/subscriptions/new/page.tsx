import { Breadcrumbs } from '@/components/breadcrumbs'
import { ResetAfterSubmit } from '@/components/reset-after-submit'
import { RoutedEditorSheet } from '@/components/routed-editor-sheet'
import { isCapabilityLocked } from '@/features/billing/adapters/capability-lock'
import { LockedPage } from '@/features/billing/ui/LockedPage'
import { QuotaGate } from '@/features/billing/ui/QuotaGate'
import { loadCustomersAndPlans } from '@/features/subscriptions/adapters/load-subscription-form'
import { SubscriptionForm } from '@/features/subscriptions/ui/SubscriptionForm'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { requireCapabilityPage } from '@/shared/org/membership'
import { EmptyState, Main, PageHeader } from '@cbrl/design'
import Link from 'next/link'
import { connection } from 'next/server'

export default async function NewSubscriptionPage() {
  await connection()
  const ctx = await requireCapabilityPage('canManageSubscriptions', '/subscriptions')

  if (await isCapabilityLocked(ctx.membership.orgId, 'plans.recurring')) {
    return <LockedPage capability="plans.recurring" />
  }

  const { activeUnitId } = await resolveActiveUnit(ctx.membership)
  const { customers, plans } = await loadCustomersAndPlans(ctx.membership.orgId, activeUnitId)

  if (plans.length === 0) {
    return (
      <Main width="narrow">
        <Breadcrumbs
          crumbs={[
            { label: 'Assinaturas', href: '/subscriptions' },
            { label: 'Nova', href: null },
          ]}
        />
        <PageHeader title="Nova assinatura" />
        <EmptyState
          title="Cadastre um plano antes de criar assinaturas"
          description="Nenhum plano ativo cadastrado."
          actionSlot={<Link href="/plans/new">Novo plano</Link>}
        />
      </Main>
    )
  }

  if (customers.length === 0) {
    return (
      <Main width="narrow">
        <Breadcrumbs
          crumbs={[
            { label: 'Assinaturas', href: '/subscriptions' },
            { label: 'Nova', href: null },
          ]}
        />
        <PageHeader title="Nova assinatura" />
        <EmptyState
          title="Cadastre um cliente antes de criar assinaturas"
          description="Nenhum cliente cadastrado."
          actionSlot={<Link href="/customers">Novo cliente</Link>}
        />
      </Main>
    )
  }

  return (
    <Main width="narrow">
      <Breadcrumbs
        crumbs={[
          { label: 'Assinaturas', href: '/subscriptions' },
          { label: 'Nova', href: null },
        ]}
      />
      <PageHeader title="Nova assinatura" />
      <QuotaGate quota="subscriptions">
        <ResetAfterSubmit>
          <RoutedEditorSheet
            title="Nova assinatura"
            closeHref="/subscriptions"
            formId="new-subscriptions-form"
            submitLabel="Criar assinatura"
          >
            <SubscriptionForm customers={customers} plans={plans} formId="new-subscriptions-form" />
          </RoutedEditorSheet>
        </ResetAfterSubmit>
      </QuotaGate>
    </Main>
  )
}
