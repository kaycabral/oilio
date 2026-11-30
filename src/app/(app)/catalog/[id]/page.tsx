import { Breadcrumbs } from '@/components/breadcrumbs'
import { isCatalogService } from '@/domain'
import { loadEditCatalogItemPage } from '@/features/catalog/adapters/load-catalog'
import { CatalogItemForm } from '@/features/catalog/ui/CatalogItemForm'
import { ServiceMemberOperationsForm } from '@/features/catalog/ui/ServiceMemberOperationsForm'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function EditCatalogItemPage({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const { item, units, categories, memberOperations } = await loadEditCatalogItemPage(id)

  return (
    <Main width="narrow">
      <div className="space-y-6">
        <Breadcrumbs
          crumbs={[
            { label: 'Catálogo', href: '/catalog' },
            { label: item.name, href: null },
          ]}
        />
        <h1 className="text-2xl font-semibold max-md:sr-only">Editar item</h1>
        <CatalogItemForm
          key={item.updatedAt}
          kind={item.kind}
          item={item}
          units={units}
          categories={categories}
        />

        {isCatalogService(item) ? (
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Profissionais que executam</h2>
            <p className="text-muted-foreground text-sm">
              Quem aparece no calendário público pra este serviço — mesmo dado também editável em{' '}
              <strong>Profissionais</strong>.
            </p>
            <ServiceMemberOperationsForm
              key={item.updatedAt}
              service={item}
              memberOperations={memberOperations}
            />
          </section>
        ) : null}
      </div>
    </Main>
  )
}
