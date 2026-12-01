import { Breadcrumbs } from '@/components/breadcrumbs'
import { ResetAfterSubmit } from '@/components/reset-after-submit'
import { RoutedEditorSheet } from '@/components/routed-editor-sheet'
import { loadNewPlanPage } from '@/features/plans/adapters/load-plans'
import { PlanForm } from '@/features/plans/ui/PlanForm'
import { Main, PageHeader } from '@cbrl/design'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'

export default async function NewPlanPage() {
  await connection()
  const { units, catalogItems, categories, locked } = await loadNewPlanPage()

  if (locked) notFound()

  return (
    <Main width="narrow">
      <div className="space-y-4">
        <Breadcrumbs
          crumbs={[
            { label: 'Planos', href: '/plans' },
            { label: 'Novo', href: null },
          ]}
        />
        <PageHeader title="Novo plano" />
        <ResetAfterSubmit>
          <RoutedEditorSheet
            title="Novo plano"
            closeHref="/plans"
            formId="new-plans-form"
            submitLabel="Criar"
          >
            <PlanForm
              units={units}
              catalogItems={catalogItems}
              categories={categories}
              formId="new-plans-form"
            />
          </RoutedEditorSheet>
        </ResetAfterSubmit>
      </div>
    </Main>
  )
}
