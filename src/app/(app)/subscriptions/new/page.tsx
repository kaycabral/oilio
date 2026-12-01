import { Breadcrumbs } from '@/components/breadcrumbs'
import { ResetAfterSubmit } from '@/components/reset-after-submit'
import { RoutedEditorSheet } from '@/components/routed-editor-sheet'
import { isCapabilityLocked } from '@/features/billing/adapters/capability-lock'
import { loadCustomersAndPlans } from '@/features/subscriptions/adapters/load-subscription-form'
import { SubscriptionForm } from '@/features/subscriptions/ui/SubscriptionForm'
import { requireCapabilityPage } from '@/shared/org/membership'
import { Button, Main, PageHeader } from '@cbrl/design'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'

export default async function NewSubscriptionPage() {
  await connection()
  const ctx = await requireCapabilityPage('canManageSubscriptions', '/subscriptions')

  if (await isCapabilityLocked(ctx.membership.orgId, 'plans.recurring')) notFound()

  const { customers, plans } = await loadCustomersAndPlans(ctx.membership.orgId)

  if (plans.length === 0) {
    return (
      <Main width="narrow">
        <div className="space-y-4">
          <Breadcrumbs
            crumbs={[
              { label: 'Assinaturas', href: '/subscriptions' },
              { label: 'Nova', href: null },
            ]}
          />
          <PageHeader title="Nova assinatura" />
          <div className="border-border bg-muted/20 rounded-md border p-6 text-sm">
            <p>Nenhum plano ativo cadastrado.</p>
            <Button asChild variant="outline" className="mt-3">
              <Link href="/plans/new">Cadastrar plano</Link>
            </Button>
          </div>
        </div>
      </Main>
    )
  }

  if (customers.length === 0) {
    return (
      <Main width="narrow">
        <div className="space-y-4">
          <Breadcrumbs
            crumbs={[
              { label: 'Assinaturas', href: '/subscriptions' },
              { label: 'Nova', href: null },
            ]}
          />
          <PageHeader title="Nova assinatura" />
          <div className="border-border bg-muted/20 rounded-md border p-6 text-sm">
            <p>Nenhum cliente cadastrado.</p>
            <Button asChild variant="outline" className="mt-3">
              <Link href="/customers">Convidar cliente</Link>
            </Button>
          </div>
        </div>
      </Main>
    )
  }

  return (
    <Main width="narrow">
      <div className="space-y-4">
        <Breadcrumbs
          crumbs={[
            { label: 'Assinaturas', href: '/subscriptions' },
            { label: 'Nova', href: null },
          ]}
        />
        <PageHeader title="Nova assinatura" />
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
      </div>
    </Main>
  )
}
