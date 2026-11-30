import { Breadcrumbs } from '@/components/breadcrumbs'
import { loadEditPlanPage } from '@/features/plans/adapters/load-plans'
import { PlanForm } from '@/features/plans/ui/PlanForm'
import { Main } from '@cbrl/design'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'

export default async function EditPlanPage({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const data = await loadEditPlanPage(id)

  if (data.locked) notFound()

  const { plan, units, catalogItems, categories } = data

  return (
    <Main width="narrow">
      <div className="space-y-4">
        <Breadcrumbs
          crumbs={[
            { label: 'Planos', href: '/plans' },
            { label: plan.name, href: null },
          ]}
        />
        <h1 className="text-2xl font-semibold max-md:sr-only">Editar plano</h1>
        <PlanForm
          key={plan.updatedAt}
          plan={plan}
          units={units}
          catalogItems={catalogItems}
          categories={categories}
        />
      </div>
    </Main>
  )
}
