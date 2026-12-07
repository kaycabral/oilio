import { Breadcrumbs } from '@/components/breadcrumbs'
import { ResetAfterSubmit } from '@/components/reset-after-submit'
import { RoutedEditorSheet } from '@/components/routed-editor-sheet'
import { LockedPage } from '@/features/billing/ui/LockedPage'
import { QuotaGate } from '@/features/billing/ui/QuotaGate'
import { loadNewPlanPage } from '@/features/plans/adapters/load-plans'
import { PlanForm } from '@/features/plans/ui/PlanForm'
import { Main, PageHeader } from '@cbrl/design'
import { connection } from 'next/server'

export default async function NewPlanPage() {
  await connection()
  const { catalogItems, categories, locked } = await loadNewPlanPage()

  if (locked) return <LockedPage capability="plans.recurring" />

  return (
    <Main width="narrow">
      <Breadcrumbs
        crumbs={[
          { label: 'Planos', href: '/plans' },
          { label: 'Novo', href: null },
        ]}
      />
      <PageHeader title="Novo plano" />
      <QuotaGate quota="plans">
        <ResetAfterSubmit>
          <RoutedEditorSheet
            title="Novo plano"
            closeHref="/plans"
            formId="new-plans-form"
            submitLabel="Criar"
          >
            <PlanForm catalogItems={catalogItems} categories={categories} formId="new-plans-form" />
          </RoutedEditorSheet>
        </ResetAfterSubmit>
      </QuotaGate>
    </Main>
  )
}
