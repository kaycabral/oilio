import { Breadcrumbs } from '@/components/breadcrumbs'
import { loadEditCatalogItemPage } from '@/features/catalog/adapters/load-catalog'
import { CatalogItemForm } from '@/features/catalog/ui/CatalogItemForm'
import { Main, PageHeader } from '@cbrl/design'
import { connection } from 'next/server'

export default async function EditCatalogItemPage({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const { item, units, categories, memberOperations, canDelete, removable } =
    await loadEditCatalogItemPage(id)

  return (
    <Main width="narrow">
      <Breadcrumbs
        crumbs={[
          { label: 'Catálogo', href: '/catalog' },
          { label: item.name, href: null },
        ]}
      />
      <PageHeader title="Editar item" />
      <CatalogItemForm
        key={item.updatedAt}
        item={item}
        units={units}
        categories={categories}
        memberOperations={memberOperations}
        canDelete={canDelete}
        removable={removable}
      />
    </Main>
  )
}
