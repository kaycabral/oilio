import { Breadcrumbs } from '@/components/breadcrumbs'
import { LockedPage } from '@/features/billing/ui/LockedPage'
import { loadEditPlanPage } from '@/features/plans/adapters/load-plans'
import { PlanForm } from '@/features/plans/ui/PlanForm'
import { Main, PageHeader } from '@cbrl/design'
import { connection } from 'next/server'

export default async function EditPlanPage({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const data = await loadEditPlanPage(id)

  if (data.locked) return <LockedPage capability="plans.recurring" />

  const { plan, catalogItems, categories } = data

  return (
    <Main width="narrow">
      <Breadcrumbs
        crumbs={[
          { label: 'Planos', href: '/plans' },
          { label: plan.name, href: null },
        ]}
      />
      <PageHeader title="Editar plano" />
      <PlanForm
        key={plan.updatedAt}
        plan={plan}
        catalogItems={catalogItems}
        categories={categories}
      />
    </Main>
  )
}
