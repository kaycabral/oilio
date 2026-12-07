import { loadCatalogPage } from '@/features/catalog/adapters/load-catalog'
import { CatalogList } from '@/features/catalog/ui/CatalogList'
import { CategoryManager } from '@/features/catalog/ui/CategoryManager'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{
    kind?: string
    categoryId?: string
    status?: string
    q?: string
    new?: string
    edit?: string
  }>
}) {
  await connection()
  const params = await searchParams
  const {
    items,
    categories,
    categoryLabelById,
    kindFilter,
    categoryFilter,
    statusFilter,
    searchQuery,
    createKind,
    canManage,
    canDelete,
    state,
    createForm,
    openCreate,
    editItem,
  } = await loadCatalogPage(params)

  return (
    <Main width="default">
      <CatalogList
        items={items}
        categoryLabelById={categoryLabelById}
        categories={categories}
        kindFilter={kindFilter}
        categoryFilter={categoryFilter}
        statusFilter={statusFilter}
        searchQuery={searchQuery}
        createKind={createKind}
        canManage={canManage}
        canDelete={canDelete}
        isFiltered={state === 'filtered-empty'}
        createForm={createForm}
        openCreate={openCreate}
        editItem={editItem}
      />

      {state !== 'empty' ? (
        <CategoryManager categories={categories} canManage={canManage} canDelete={canDelete} />
      ) : null}
    </Main>
  )
}
