import { Breadcrumbs } from '@/components/breadcrumbs'
import { ResetAfterSubmit } from '@/components/reset-after-submit'
import { RoutedEditorSheet } from '@/components/routed-editor-sheet'
import { loadNewCatalogItemPage } from '@/features/catalog/adapters/load-catalog'
import { CatalogItemForm } from '@/features/catalog/ui/CatalogItemForm'
import { Main, PageHeader } from '@cbrl/design'
import { connection } from 'next/server'

export default async function NewCatalogItemPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>
}) {
  await connection()
  const params = await searchParams
  const { kind, units, categories } = await loadNewCatalogItemPage(params)

  return (
    <Main width="narrow">
      <div className="space-y-4">
        <Breadcrumbs
          crumbs={[
            { label: 'Catálogo', href: '/catalog' },
            { label: 'Novo', href: null },
          ]}
        />
        <PageHeader title="Novo item" />
        <ResetAfterSubmit>
          <RoutedEditorSheet
            title="Novo item"
            closeHref="/catalog"
            formId="new-catalog-form"
            submitLabel="Criar"
          >
            <CatalogItemForm
              kind={kind}
              units={units}
              categories={categories}
              formId="new-catalog-form"
            />
          </RoutedEditorSheet>
        </ResetAfterSubmit>
      </div>
    </Main>
  )
}
